const express = require("express");
const prisma = require("../config/database");
const { authenticate } = require("../middleware/auth");
const { broadcast } = require("../utils/sse");
const router = express.Router();
router.use(authenticate);

const idOf = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null;
const fail = (res, status, message) => res.status(status).json({ message });
const member = (chatId, userId) => prisma.chatMember.findUnique({ where: { chat_id_user_id: { chat_id: chatId, user_id: userId } } });

router.get("/users", async (req, res, next) => {
  try {
    const q = String(req.query.q || "").trim().slice(0, 80);
    const users = await prisma.user.findMany({
      where: {
        id: { not: req.user.id },
        is_active: true,
        ...(q ? { OR: [{ nama: { contains: q } }, { username: { contains: q } }] } : {})
      },
      select: {
        id: true,
        nama: true,
        username: true,
        foto_profile: true,
        role: true
      },
      take: 30,
      orderBy: { nama: "asc" }
    });
    res.json(users);
  } catch (e) { next(e); }
});

router.get("/", async (req, res, next) => {
  try {
    const rows = await prisma.chatMember.findMany({
      where: { user_id: req.user.id },
      include: {
        chat: {
          include: {
            members: {
              include: {
                user: {
                  select: { id: true, nama: true, username: true, foto_profile: true, role: true }
                }
              }
            },
            messages: {
              take: 1,
              orderBy: { id: "desc" }
            }
          }
        }
      }
    });

    // Sort active conversations by latest message / activity desc
    const chats = await Promise.all(rows.map(async row => {
      const other = row.chat.members.find(m => m.user_id !== req.user.id)?.user || null;
      const lastMessage = row.chat.messages[0] || null;
      const isUnread = Boolean(
        lastMessage &&
        lastMessage.sender_id !== req.user.id &&
        (!row.last_read_at || new Date(lastMessage.created_at) > new Date(row.last_read_at))
      );
      const unreadCount = isUnread ? await prisma.chatMessage.count({
        where: {
          chat_id: row.chat_id,
          sender_id: { not: req.user.id },
          ...(row.last_read_at ? { created_at: { gt: row.last_read_at } } : {})
        }
      }) : 0;
      return {
        id: row.chat_id,
        other,
        lastMessage,
        lastReadAt: row.last_read_at,
        isUnread,
        unreadCount,
        updatedAt: lastMessage ? lastMessage.created_at : row.chat.created_at
      };
    }));
    chats.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));

    res.json(chats);
  } catch (e) { next(e); }
});

router.post("/", async (req, res, next) => {
  try {
    const other = idOf(req.body?.user_id);
    if (!other || other === req.user.id) return fail(res, 400, "Pilih pengguna lain yang valid");
    const targetUser = await prisma.user.findUnique({ where: { id: other }, select: { id: true, nama: true, is_active: true } });
    if (!targetUser || targetUser.is_active === false) return fail(res, 404, "Pengguna tidak ditemukan atau tidak aktif");

    const [first_user_id, second_user_id] = [req.user.id, other].sort((a, b) => a - b);
    const chat = await prisma.chat.upsert({
      where: { first_user_id_second_user_id: { first_user_id, second_user_id } },
      update: {},
      create: {
        first_user_id,
        second_user_id,
        members: {
          create: [{ user_id: first_user_id }, { user_id: second_user_id }]
        }
      }
    });
    res.json({ id: chat.id });
  } catch (e) { next(e); }
});

router.get("/:id/messages", async (req, res, next) => {
  try {
    const chatId = idOf(req.params.id), before = req.query.before ? idOf(req.query.before) : null;
    if (!chatId || (req.query.before && !before)) return fail(res, 400, "ID tidak valid");
    if (!await member(chatId, req.user.id)) return fail(res, 404, "Percakapan tidak ditemukan");

    const messages = await prisma.chatMessage.findMany({
      where: { chat_id: chatId, ...(before ? { id: { lt: before } } : {}) },
      orderBy: { id: "desc" },
      take: 50
    });
    res.json(messages.reverse());
  } catch (e) { next(e); }
});

router.post("/:id/messages", async (req, res, next) => {
  try {
    const chatId = idOf(req.params.id);
    const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
    if (!chatId || !body || body.length > 4000) return fail(res, 400, "Pesan harus berisi 1–4000 karakter");
    if (!await member(chatId, req.user.id)) return fail(res, 404, "Percakapan tidak ditemukan");

    const sender = await prisma.user.findUnique({ where: { id: req.user.id }, select: { nama: true } });
    const senderName = sender?.nama || req.user.nama || req.user.username || "Staf";

    const [message] = await prisma.$transaction([
      prisma.chatMessage.create({
        data: {
          chat_id: chatId,
          sender_id: req.user.id,
          sender_name: senderName,
          body
        }
      }),
      prisma.chatMember.update({
        where: { chat_id_user_id: { chat_id: chatId, user_id: req.user.id } },
        data: { last_read_at: new Date() }
      })
    ]);

    const chat = await prisma.chat.findUnique({
      where: { id: chatId },
      select: { first_user_id: true, second_user_id: true }
    });

    const eventPayload = {
      chatId,
      messageId: message.id,
      action: "created",
      senderId: req.user.id,
      senderName,
      bodySnippet: body.slice(0, 120),
      createdAt: message.created_at,
      message
    };

    await Promise.all([
      broadcast("chat:updated", eventPayload, { userId: chat.first_user_id }),
      broadcast("chat:updated", eventPayload, { userId: chat.second_user_id })
    ]);

    res.status(201).json(message);
  } catch (e) { next(e); }
});

router.patch("/:id/messages/:messageId", async (req, res, next) => {
  try {
    const chatId = idOf(req.params.id);
    const messageId = idOf(req.params.messageId);
    const body = typeof req.body?.body === "string" ? req.body.body.trim() : "";
    if (!chatId || !messageId) return fail(res, 400, "ID tidak valid");
    if (!body || body.length > 4000) return fail(res, 400, "Pesan harus berisi 1–4000 karakter");
    if (!await member(chatId, req.user.id)) return fail(res, 404, "Percakapan tidak ditemukan");

    const existing = await prisma.chatMessage.findFirst({
      where: { id: messageId, chat_id: chatId }
    });
    if (!existing) return fail(res, 404, "Pesan tidak ditemukan");
    if (existing.sender_id !== req.user.id) {
      return fail(res, 403, "Anda hanya dapat mengedit pesan milik sendiri");
    }

    if (existing.body === body) {
      return res.json(existing);
    }

    const updated = await prisma.chatMessage.update({
      where: { id: messageId },
      data: {
        body,
        edited_at: new Date()
      }
    });

    const chat = await prisma.chat.findUnique({
      where: { id: chatId },
      select: { first_user_id: true, second_user_id: true }
    });

    if (chat) {
      const eventPayload = {
        chatId,
        messageId: updated.id,
        action: "edited",
        senderId: req.user.id,
        senderName: updated.sender_name,
        bodySnippet: body.slice(0, 120),
        editedAt: updated.edited_at,
        message: updated
      };
      await Promise.all([
        broadcast("chat:updated", eventPayload, { userId: chat.first_user_id }),
        broadcast("chat:updated", eventPayload, { userId: chat.second_user_id })
      ]);
    }

    res.json(updated);
  } catch (e) { next(e); }
});

router.post("/:id/messages/:messageId/forward", async (req, res, next) => {
  try {
    const chatId = idOf(req.params.id);
    const messageId = idOf(req.params.messageId);
    if (!chatId || !messageId) return fail(res, 400, "ID tidak valid");
    if (!await member(chatId, req.user.id)) return fail(res, 404, "Percakapan tidak ditemukan");

    const rawTargets = Array.isArray(req.body?.target_user_ids)
      ? req.body.target_user_ids
      : req.body?.target_user_id !== undefined
        ? [req.body.target_user_id]
        : [];

    const targetIds = [...new Set(rawTargets.map(idOf).filter(uid => uid && uid !== req.user.id))];
    if (targetIds.length === 0) return fail(res, 400, "Pilih minimal satu rekan staf tujuan yang valid");
    if (targetIds.length > 5) return fail(res, 400, "Maksimal meneruskan ke 5 rekan staf sekaligus");

    const sourceMessage = await prisma.chatMessage.findFirst({
      where: { id: messageId, chat_id: chatId }
    });
    if (!sourceMessage) return fail(res, 404, "Pesan sumber tidak ditemukan");

    const validUsers = await prisma.user.findMany({
      where: { id: { in: targetIds }, is_active: true },
      select: { id: true, nama: true }
    });
    const validUserIds = new Set(validUsers.map(u => u.id));
    const filteredTargets = targetIds.filter(uid => validUserIds.has(uid));
    if (filteredTargets.length === 0) return fail(res, 404, "Pengguna tujuan tidak ditemukan");

    const sender = await prisma.user.findUnique({ where: { id: req.user.id }, select: { nama: true } });
    const senderName = sender?.nama || req.user.nama || req.user.username || "Staf";

    const forwarded = [];
    for (const targetUserId of filteredTargets) {
      const [first_user_id, second_user_id] = [req.user.id, targetUserId].sort((a, b) => a - b);
      const targetChat = await prisma.chat.upsert({
        where: { first_user_id_second_user_id: { first_user_id, second_user_id } },
        update: {},
        create: {
          first_user_id,
          second_user_id,
          members: {
            create: [{ user_id: first_user_id }, { user_id: second_user_id }]
          }
        }
      });

      const [createdMessage] = await prisma.$transaction([
        prisma.chatMessage.create({
          data: {
            chat_id: targetChat.id,
            sender_id: req.user.id,
            sender_name: senderName,
            body: sourceMessage.body,
            is_forwarded: true,
            forwarded_from_id: sourceMessage.id
          }
        }),
        prisma.chatMember.update({
          where: { chat_id_user_id: { chat_id: targetChat.id, user_id: req.user.id } },
          data: { last_read_at: new Date() }
        })
      ]);

      const eventPayload = {
        chatId: targetChat.id,
        messageId: createdMessage.id,
        action: "created",
        isForwarded: true,
        senderId: req.user.id,
        senderName,
        bodySnippet: createdMessage.body.slice(0, 120),
        createdAt: createdMessage.created_at,
        message: createdMessage
      };
      await Promise.all([
        broadcast("chat:updated", eventPayload, { userId: first_user_id }),
        broadcast("chat:updated", eventPayload, { userId: second_user_id })
      ]);

      forwarded.push({
        chatId: targetChat.id,
        targetUserId,
        message: createdMessage
      });
    }

    res.status(201).json({ forwarded });
  } catch (e) { next(e); }
});

router.patch("/:id/read", async (req, res, next) => {
  try {
    const chatId = idOf(req.params.id);
    if (!chatId || !await member(chatId, req.user.id)) return fail(res, 404, "Percakapan tidak ditemukan");
    await prisma.chatMember.update({
      where: { chat_id_user_id: { chat_id: chatId, user_id: req.user.id } },
      data: { last_read_at: new Date() }
    });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

router.get("/:id/export", async (req, res, next) => {
  try {
    const chatId = idOf(req.params.id), format = req.query.format === "json" ? "json" : "txt";
    if (!chatId || !await member(chatId, req.user.id)) return fail(res, 404, "Percakapan tidak ditemukan");
    const chat = await prisma.chat.findUnique({
      where: { id: chatId },
      include: { members: { include: { user: { select: { nama: true } } } } }
    });
    const participantNames = chat.members.map(m => m.user?.nama || "Mantan Staf");
    res.set("Content-Disposition", `attachment; filename="yvs-chat-${chatId}.${format}"`);
    res.set("Cache-Control", "no-store");
    if (format === "json") {
      res.type("json");
      res.write('{"timezone":"Asia/Jakarta","participants":' + JSON.stringify(participantNames) + ',"messages":[');
    } else {
      res.type("text/plain; charset=utf-8");
      res.write(`YVS Chat — ${participantNames.join(" & ")}\nZona Waktu: Asia/Jakarta (WIB)\n\n`);
    }
    let cursor = 0, first = true;
    const date = new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    });
    while (true) {
      const batch = await prisma.chatMessage.findMany({
        where: { chat_id: chatId, id: { gt: cursor } },
        orderBy: { id: "asc" },
        take: 500
      });
      for (const m of batch) {
        cursor = m.id;
        if (format === "json") {
          res.write((first ? "" : ",") + JSON.stringify(m));
          first = false;
        } else {
          const flags = [
            m.is_forwarded ? "[Diteruskan]" : "",
            m.edited_at ? `(diedit ${date.format(m.edited_at)})` : ""
          ].filter(Boolean).join(" ");
          res.write(`[${date.format(m.created_at)}] ${m.sender_name}${flags ? ` ${flags}` : ""}:\n${m.body}\n\n`);
        }
      }
      if (batch.length < 500) break;
    }
    res.end(format === "json" ? "]}" : "");
  } catch (e) { if (res.headersSent) res.destroy(e); else next(e); }
});

module.exports = router;
