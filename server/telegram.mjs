import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CONFIG_FILE = path.join(__dirname, ".telegram-config.json");

function countryToFlagEmoji(cc) {
  const clean = String(cc || "").trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(clean)) return "🌍";
  return String.fromCodePoint(
    0x1f1e6 + (clean.charCodeAt(0) - 65),
    0x1f1e6 + (clean.charCodeAt(1) - 65)
  );
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function formatCountdown(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export class TelegramNotifier {
  /**
   * @param {import('./scanner.mjs').LiveMiraScanner} scanner
   * @param {() => string} getLanBaseUrl
   */
  constructor(scanner, getLanBaseUrl) {
    this.scanner = scanner;
    this.getLanBaseUrl = getLanBaseUrl;

    this.config = {
      botToken: process.env.TELEGRAM_BOT_TOKEN || "",
      chatId: process.env.TELEGRAM_CHAT_ID || "",
      botUsername: "",
      chatLabel: "",
      autoPush: true,
      autoDeleteExpired: true,
      includeChests: true,
      includeBags: true,
      minCoins: 0,
      minRatio: 0,
      minSecondsLeft: 0,
      maxSecondsLeft: 0, // 0 = push all chests immediately without hiding long ones
      onlyLowView: false,
      countries: [], // empty = all countries
    };
    this._loadConfig();

    /** @type {Set<string>} */
    this.pushedEventIds = new Set();
    /** @type {Map<string, { chatId: string, messageId: number, expiresAtMs: number }>} */
    this.activeMessages = new Map();

    this.stats = {
      totalSent: 0,
      totalDeleted: 0,
      lastError: "",
      lastSentAt: 0,
    };

    this._pollOffset = 0;
    this._polling = false;
    this._pollTimer = null;
    this._cleanupTimer = null;
  }

  _loadConfig() {
    try {
      if (!fs.existsSync(CONFIG_FILE)) return;
      const saved = JSON.parse(fs.readFileSync(CONFIG_FILE, "utf8"));
      if (saved && typeof saved === "object") {
        this.config = { ...this.config, ...saved };
      }
    } catch {}
  }

  _saveConfig() {
    try {
      fs.writeFileSync(CONFIG_FILE, JSON.stringify(this.config, null, 2), "utf8");
    } catch {}
  }

  start() {
    this.scanner.on("updated", () => this._checkNewEventsForAutoPush());
    this._cleanupTimer = setInterval(() => {
      this._checkNewEventsForAutoPush();
      this._cleanupExpiredMessages();
    }, 2_500);
    this._pollTimer = setInterval(() => this._pollBotCommands(), 3_500);
    if (this.config.botToken) {
      this._refreshBotIdentity().catch(() => {});
    }
  }

  getPublicConfig() {
    const tok = this.config.botToken || "";
    const maskedToken =
      tok.length > 12 ? `${tok.slice(0, 6)}••••••••${tok.slice(-4)}` : tok ? "••••••" : "";
    return {
      configured: Boolean(this.config.botToken && this.config.chatId),
      hasToken: Boolean(this.config.botToken),
      maskedToken,
      chatId: this.config.chatId || "",
      botUsername: this.config.botUsername || "",
      chatLabel: this.config.chatLabel || "",
      autoPush: Boolean(this.config.autoPush),
      autoDeleteExpired: Boolean(this.config.autoDeleteExpired),
      includeChests: Boolean(this.config.includeChests),
      includeBags: Boolean(this.config.includeBags),
      minCoins: Number(this.config.minCoins || 0),
      minRatio: Number(this.config.minRatio || 0),
      minSecondsLeft: Number(this.config.minSecondsLeft || 0),
      maxSecondsLeft: Number(this.config.maxSecondsLeft || 0),
      onlyLowView: Boolean(this.config.onlyLowView),
      countries: Array.isArray(this.config.countries) ? this.config.countries : [],
      stats: {
        ...this.stats,
        activeTrackedMessages: this.activeMessages.size,
      },
    };
  }

  async updateConfig(patch = {}) {
    if (typeof patch.botToken === "string") {
      const cleanTok = patch.botToken.trim();
      // Allow empty to clear, or full token (ignore masked placeholder)
      if (!cleanTok.includes("••")) {
        this.config.botToken = cleanTok;
        this._pollOffset = 0;
      }
    }
    if (typeof patch.chatId === "string") {
      this.config.chatId = patch.chatId.trim();
    }
    if (typeof patch.autoPush === "boolean") this.config.autoPush = patch.autoPush;
    if (typeof patch.autoDeleteExpired === "boolean") {
      this.config.autoDeleteExpired = patch.autoDeleteExpired;
    }
    if (typeof patch.includeChests === "boolean") this.config.includeChests = patch.includeChests;
    if (typeof patch.includeBags === "boolean") this.config.includeBags = patch.includeBags;
    if (patch.minCoins !== undefined) {
      this.config.minCoins = Math.max(0, Number(patch.minCoins) || 0);
    }
    if (patch.minRatio !== undefined) {
      this.config.minRatio = Math.max(0, Number(patch.minRatio) || 0);
    }
    if (patch.minSecondsLeft !== undefined) {
      this.config.minSecondsLeft = Math.max(0, Math.min(600, Number(patch.minSecondsLeft) || 0));
    }
    if (patch.maxSecondsLeft !== undefined) {
      this.config.maxSecondsLeft = Math.max(0, Math.min(3600, Number(patch.maxSecondsLeft) || 0));
    }
    if (typeof patch.onlyLowView === "boolean") this.config.onlyLowView = patch.onlyLowView;
    if (Array.isArray(patch.countries)) {
      this.config.countries = patch.countries
        .map((c) => String(c || "").trim().toUpperCase())
        .filter((c) => /^[A-Z]{2}$/.test(c));
    }

    if (this.config.botToken) {
      await this._refreshBotIdentity();
    } else {
      this.config.botUsername = "";
    }
    this._saveConfig();
    return this.getPublicConfig();
  }

  async _tgCall(method, body = {}, tokenOverride = "") {
    const token = (tokenOverride || this.config.botToken || "").trim();
    if (!token) throw new Error("Chưa nhập Bot Token");
    const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(9000),
    });
    const j = await r.json();
    if (!j?.ok) {
      const msg = j?.description || `HTTP ${r.status}`;
      this.stats.lastError = msg;
      throw new Error(msg);
    }
    this.stats.lastError = "";
    return j.result;
  }

  async _refreshBotIdentity(tokenOverride = "") {
    const me = await this._tgCall("getMe", {}, tokenOverride);
    if (me?.username) {
      this.config.botUsername = me.username;
      this._saveConfig();
    }
    return me;
  }

  /**
   * Automatically detects the user's Chat ID after they send /start or any message to their bot!
   */
  async detectChatId(tokenInput = "") {
    const tok =
      tokenInput && !tokenInput.includes("••") ? tokenInput.trim() : this.config.botToken;
    if (!tok) {
      return { ok: false, error: "Vui lòng dán Bot Token từ @BotFather trước." };
    }
    try {
      const me = await this._refreshBotIdentity(tok);
      const updates = await this._tgCall(
        "getUpdates",
        { limit: 25, allowed_updates: ["message", "channel_post"] },
        tok
      );
      const list = Array.isArray(updates) ? [...updates].reverse() : [];
      for (const u of list) {
        const msg = u.message || u.channel_post;
        if (msg?.chat?.id) {
          const cid = String(msg.chat.id);
          const label =
            msg.chat.title ||
            (msg.chat.username ? `@${msg.chat.username}` : "") ||
            [msg.chat.first_name, msg.chat.last_name].filter(Boolean).join(" ") ||
            cid;
          this.config.botToken = tok;
          this.config.chatId = cid;
          this.config.chatLabel = label;
          this._saveConfig();
          return {
            ok: true,
            chatId: cid,
            chatLabel: label,
            botUsername: me?.username || "",
            config: this.getPublicConfig(),
          };
        }
      }
      return {
        ok: false,
        botUsername: me?.username || "",
        error: me?.username
          ? `Chưa thấy tin nhắn nào! Hãy mở Telegram tìm @${me.username} rồi bấm Start (/start), sau đó bấm lại nút này.`
          : "Chưa thấy tin nhắn nào gửi tới Bot. Hãy nhắn /start cho Bot trên Telegram trước.",
      };
    } catch (err) {
      return { ok: false, error: `Lỗi Telegram API: ${err.message}` };
    }
  }

  _matchesAutoFilter(ev) {
    if (!this.config.botToken || !this.config.chatId || !this.config.autoPush) return false;
    if (ev.event_kind === "chest" && !this.config.includeChests) return false;
    if (ev.event_kind === "bag" && !this.config.includeBags) return false;
    if (ev.chest_status === "hung") return false;

    const now = Date.now();
    const leftSec = Math.floor((ev.expires_at_ms - now) / 1000);
    if (leftSec < (this.config.minSecondsLeft || 0)) return false;
    if ((this.config.maxSecondsLeft || 0) > 0 && leftSec > this.config.maxSecondsLeft) return false;
    if (ev.total_coins < (this.config.minCoins || 0)) return false;

    const denom = Math.max(1, Number(ev.winner_count || 1));
    const ratio = ev.total_coins / denom;
    if (this.config.minRatio > 0 && ratio + 1e-9 < this.config.minRatio) return false;

    if (
      this.config.onlyLowView &&
      ev.event_kind === "chest" &&
      ev.viewer_count >= ev.winner_count
    ) {
      return false;
    }

    if (Array.isArray(this.config.countries) && this.config.countries.length > 0) {
      const cc = String(ev.country_code || "").toUpperCase();
      if (!this.config.countries.includes(cc)) return false;
    }
    return true;
  }

  async _checkNewEventsForAutoPush() {
    if (!this.config.botToken || !this.config.chatId || !this.config.autoPush) return;
    const events = this.scanner.getEventsSnapshot();
    for (const ev of events) {
      if (this.pushedEventIds.has(ev.reward_event_id)) continue;
      if (!this._matchesAutoFilter(ev)) continue;
      this.pushedEventIds.add(ev.reward_event_id);
      this.sendEventToTelegram(ev, false).catch(() => {});
    }
  }

  _buildMessagePayload(ev) {
    const now = Date.now();
    const leftMs = Math.max(0, ev.expires_at_ms - now);
    const openTimeStr = new Date(ev.expires_at_ms).toLocaleTimeString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    const denom = Math.max(1, Number(ev.winner_count || 1));
    const ratioStr = (ev.total_coins / denom).toLocaleString("vi-VN", {
      maximumFractionDigits: 2,
    });
    const flag = countryToFlagEmoji(ev.country_code);
    const cc = escapeHtml(ev.country_code || "VN");
    const rank = ev.rank_label ? ` · <b>${escapeHtml(ev.rank_label)}</b>` : "";
    const lowViewTag =
      ev.event_kind === "chest" && ev.viewer_count < ev.winner_count
        ? "\n⚡ <b>VIEW &lt; SUẤT — CỰC DỄ TRÚNG!</b>"
        : "";
    const head =
      ev.event_kind === "bag"
        ? `♧ <b>TÚI QUÀ TIKTOK · LV${ev.bag_level ?? 2}</b>`
        : ev.chest_type === "gold"
          ? `🟡 <b>RƯƠNG VÀNG TIKTOK</b>`
          : `🎁 <b>RƯƠNG XU TIKTOK</b>`;
    const commentLine =
      ev.event_kind === "bag" && ev.bag_comment
        ? `\n💬 Bình luận: <code>${escapeHtml(ev.bag_comment)}</code>`
        : "";
    const senderLine = ev.sender_name
      ? `\n🎀 Người thả: <code>${escapeHtml(ev.sender_name)}</code>`
      : "";

    const tiktokWebUrl = `https://www.tiktok.com/@${encodeURIComponent(ev.creator)}/live`;
    const lanBase = this.getLanBaseUrl ? this.getLanBaseUrl() : "";
    const deepLauncherUrl = lanBase
      ? `${lanBase}/live/go/${encodeURIComponent(ev.room_id)}?u=${encodeURIComponent(ev.creator)}`
      : "";

    const text =
      `${head}  ${flag} <b>${cc}</b>${rank}\n` +
      `👤 Kênh: <b>@${escapeHtml(ev.creator)}</b>\n` +
      `🪙 Thưởng: <b>${ev.total_coins} xu / ${denom} suất</b> (Ratio <b>${ratioStr}</b>)\n` +
      `👥 Người xem: <b>${ev.viewer_count}</b>` +
      senderLine +
      commentLine +
      lowViewTag +
      `\n⏱ Nổ sau: <b>${formatCountdown(leftMs)}</b> (lúc ${openTimeStr})`;

    const inlineRow1 = [{ text: `🔥 Mở LIVE @${ev.creator}`, url: tiktokWebUrl }];
    const keyboard = [inlineRow1];
    // Note: Telegram Bot API rejects private LAN IPs (192.168.x.x / localhost) in inline_keyboard url buttons,
    // so only attach deepLauncherUrl as an inline button when hosted on a public HTTPS domain;
    // on LAN, put the clickable LAN deep-link helper inside HTML text!
    let finalText = text;
    if (deepLauncherUrl) {
      if (/^https:\/\//i.test(deepLauncherUrl)) {
        keyboard.push([{ text: "📲 Ép mở thẳng App TikTok", url: deepLauncherUrl }]);
      } else {
        finalText += `\n🔗 Mở nhanh cùng Wi-Fi: ${escapeHtml(deepLauncherUrl)}`;
      }
    }

    return {
      text: finalText,
      reply_markup: { inline_keyboard: keyboard },
    };
  }

  async sendEventToTelegram(ev, isManual = false) {
    if (!this.config.botToken || !this.config.chatId) {
      throw new Error("Chưa cấu hình Bot Token hoặc Chat ID");
    }
    const payload = this._buildMessagePayload(ev);
    const sent = await this._tgCall("sendMessage", {
      chat_id: this.config.chatId,
      text: payload.text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: payload.reply_markup,
    });

    this.stats.totalSent++;
    this.stats.lastSentAt = Date.now();
    this.pushedEventIds.add(ev.reward_event_id);

    if (sent?.message_id) {
      this.activeMessages.set(ev.reward_event_id, {
        chatId: String(this.config.chatId),
        messageId: sent.message_id,
        expiresAtMs: ev.expires_at_ms,
      });
    }
    return { ok: true, messageId: sent?.message_id, manual: isManual };
  }

  async sendTestMessage() {
    if (!this.config.botToken || !this.config.chatId) {
      return { ok: false, error: "Vui lòng nhập đủ Bot Token và Chat ID trước khi gửi thử." };
    }
    try {
      const st = this.scanner.getStatus();
      const active = this.scanner.getEventsSnapshot();
      if (active.length > 0) {
        await this.sendEventToTelegram(active[0], true);
        return {
          ok: true,
          message: `Đã đẩy thử ngay phòng @${active[0].creator} (${active[0].total_coins}/${active[0].winner_count} xu) sang Telegram!`,
        };
      }
      await this._tgCall("sendMessage", {
        chat_id: this.config.chatId,
        parse_mode: "HTML",
        disable_web_page_preview: true,
        text:
          `✅ <b>Kết nối Bot Rương LiveMira thành công!</b>\n` +
          `📡 Đang canh trực tiếp: <b>${st.liveRoomsCount} phòng LIVE</b> tại <b>${st.countriesCount || 1} quốc gia</b> (${st.wsConnectedCount} WS).\n` +
          `⚙️ Tự động đẩy rương mới: <b>${this.config.autoPush ? "BẬT" : "TẮT"}</b> (Tối thiểu <b>${this.config.minCoins} xu</b>, Ratio ≥ <b>${this.config.minRatio}</b>).\n` +
          `💡 Gõ /list để lấy rương đang mở, /status để xem thống kê, /min 20 để lọc xu, /off để tạm dừng.`,
      });
      this.stats.totalSent++;
      this.stats.lastSentAt = Date.now();
      return { ok: true, message: "Đã gửi tin nhắn kiểm tra thành công tới Telegram trên điện thoại!" };
    } catch (err) {
      return { ok: false, error: `Không gửi được: ${err.message}` };
    }
  }

  async _cleanupExpiredMessages() {
    if (!this.config.autoDeleteExpired || !this.config.botToken || !this.activeMessages.size) return;
    const now = Date.now();
    for (const [evId, meta] of this.activeMessages) {
      if (now >= meta.expiresAtMs + 2500) {
        this.activeMessages.delete(evId);
        this._tgCall("deleteMessage", {
          chat_id: meta.chatId,
          message_id: meta.messageId,
        })
          .then(() => {
            this.stats.totalDeleted++;
          })
          .catch(() => {});
      }
    }
  }

  async _pollBotCommands() {
    if (this._polling || !this.config.botToken) return;
    this._polling = true;
    try {
      const updates = await this._tgCall("getUpdates", {
        offset: this._pollOffset ? this._pollOffset + 1 : undefined,
        limit: 15,
        timeout: 0,
        allowed_updates: ["message"],
      });
      for (const u of Array.isArray(updates) ? updates : []) {
        this._pollOffset = Math.max(this._pollOffset, u.update_id);
        const msg = u.message;
        const text = String(msg?.text || "").trim();
        if (!text.startsWith("/") || !msg?.chat?.id) continue;

        const cid = String(msg.chat.id);
        const [rawCmd, arg1] = text.split(/\s+/);
        const cmd = rawCmd.toLowerCase().split("@")[0];

        if (cmd === "/start") {
          if (!this.config.chatId) {
            this.config.chatId = cid;
            this.config.chatLabel =
              msg.chat.title ||
              (msg.chat.username ? `@${msg.chat.username}` : "") ||
              msg.chat.first_name ||
              cid;
            this._saveConfig();
          }
          const st = this.scanner.getStatus();
          await this._tgCall("sendMessage", {
            chat_id: cid,
            parse_mode: "HTML",
            text:
              `🤖 <b>Bot Săn Rương LiveMira đã sẵn sàng!</b>\n` +
              `🆔 Chat ID của bạn: <code>${cid}</code>\n` +
              `📡 Đang canh: <b>${st.liveRoomsCount} phòng</b> (${st.countriesCount || 1} nước · ${st.wsConnectedCount} WS)\n\n` +
              `<b>Lệnh điều khiển nhanh trên điện thoại:</b>\n` +
              `• /list — Gửi ngay tất cả rương đang đếm ngược\n` +
              `• /status — Xem thống kê bộ quét\n` +
              `• /on hoặc /off — Bật / tắt tự động bắn rương\n` +
              `• /min 20 — Chỉ bắn rương từ 20 xu trở lên\n` +
              `• /ratio 1.25 — Chỉ bắn rương có Ratio ≥ 1.25\n` +
              `• /clean — Thu hồi các tin nhắn rương cũ`,
          });
        } else if (cmd === "/status") {
          const st = this.scanner.getStatus();
          await this._tgCall("sendMessage", {
            chat_id: cid,
            parse_mode: "HTML",
            text:
              `📊 <b>Trạng thái LiveMira</b>\n` +
              `• Phòng LIVE đang canh: <b>${st.liveRoomsCount}</b> (${(st.activeCountries || []).join(", ") || "VN"})\n` +
              `• Kết nối WebSocket: <b>${st.wsConnectedCount}</b>\n` +
              `• Đang có: <b>${st.activeEventsCount} rương/túi</b> đang đếm ngược\n` +
              `• Đã bắt tổng cộng: <b>${st.totalChestsCaught} rương</b> · <b>${st.totalBagsCaught} túi</b>\n` +
              `• Auto-Push: <b>${this.config.autoPush ? "BẬT" : "TẮT"}</b> (Min <b>${this.config.minCoins} xu</b>, Ratio ≥ <b>${this.config.minRatio}</b>)`,
          });
        } else if (cmd === "/list") {
          const list = this.scanner.getEventsSnapshot().slice(0, 8);
          if (!list.length) {
            await this._tgCall("sendMessage", {
              chat_id: cid,
              text: "⏳ Hiện chưa có phòng nào đang mở rương ngay giây này. Bot sẽ tự bắn ngay khi có rương mới nổ ra!",
            });
          } else {
            for (const ev of list) {
              await this.sendEventToTelegram(ev, true).catch(() => {});
            }
          }
        } else if (cmd === "/on" || cmd === "/off") {
          this.config.autoPush = cmd === "/on";
          this._saveConfig();
          await this._tgCall("sendMessage", {
            chat_id: cid,
            text: this.config.autoPush
              ? "✅ Đã BẬT tự động bắn rương mới về điện thoại!"
              : "⏸ Đã TẮT tự động bắn rương (bạn vẫn có thể bấm '📲 Gửi ĐT' trên máy tính).",
          });
        } else if (cmd === "/min") {
          const val = Math.max(0, Number(arg1) || 0);
          this.config.minCoins = val;
          this._saveConfig();
          await this._tgCall("sendMessage", {
            chat_id: cid,
            text: `✅ Đã đặt mức lọc tối thiểu: ${val} xu.`,
          });
        } else if (cmd === "/ratio") {
          const val = Math.max(0, Number(arg1) || 0);
          this.config.minRatio = val;
          this._saveConfig();
          await this._tgCall("sendMessage", {
            chat_id: cid,
            text: `✅ Đã đặt Ratio tối thiểu: ${val}.`,
          });
        } else if (cmd === "/clean") {
          let count = 0;
          for (const [evId, meta] of this.activeMessages) {
            this.activeMessages.delete(evId);
            await this._tgCall("deleteMessage", {
              chat_id: meta.chatId,
              message_id: meta.messageId,
            })
              .then(() => count++)
              .catch(() => {});
          }
          await this._tgCall("sendMessage", {
            chat_id: cid,
            text: `🧹 Đã dọn ${count} tin nhắn rương cũ.`,
          });
        }
      }
    } catch {} finally {
      this._polling = false;
    }
  }
}
