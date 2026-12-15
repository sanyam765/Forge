const Message = require("../models/message.model");
const {
  verifyProjectMemberAccess,
  createAndPopulateMessage,
} = require("../utils/teamAccess");

// GET /api/messages/project/:projectId - Fetch recent history or catch up from ?afterSeq=N
const getProjectMessages = async (req, res, next) => {
  try {
    const { projectId } = req.params;
    await verifyProjectMemberAccess(projectId, req.user);

    const afterSeq = Number(req.query?.afterSeq);
    if (!Number.isNaN(afterSeq) && afterSeq >= 0 && req.query.afterSeq !== undefined) {
      const missed = await Message.find({ project: projectId, seq: { $gt: afterSeq } })
        .populate("sender", "name role college")
        .sort({ seq: 1, createdAt: 1 })
        .limit(200);

      return res.json({
        success: true,
        messages: missed,
      });
    }

    const messages = await Message.find({ project: projectId })
      .populate("sender", "name role college")
      .sort({ seq: -1, createdAt: -1 })
      .limit(100);

    res.json({
      success: true,
      messages: messages.reverse(),
    });
  } catch (error) {
    next(error);
  }
};

// POST /api/messages/project/:projectId - REST fallback to post a chat message
const sendProjectMessage = async (req, res, next) => {
  try {
    const { projectId } = req.params;
    await verifyProjectMemberAccess(projectId, req.user);

    const message = await createAndPopulateMessage(
      projectId,
      req.user._id,
      req.body?.text,
      req.body?.clientMsgId
    );

    const io = req.app.get("io");
    if (io) {
      io.to(`project:${projectId}`).emit("new-message", message);
    }

    res.status(201).json({
      success: true,
      message,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getProjectMessages,
  sendProjectMessage,
};
