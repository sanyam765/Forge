const mongoose = require("mongoose");

const messageSchema = new mongoose.Schema(
  {
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    text: {
      type: String,
      required: [true, "Message text is required"],
      trim: true,
      maxlength: [1500, "Message cannot exceed 1500 characters"],
    },
    seq: {
      type: Number,
      default: 0,
    },
    clientMsgId: {
      type: String,
      trim: true,
    },
  },
  { timestamps: true }
);

messageSchema.index({ project: 1, createdAt: 1 });
messageSchema.index({ project: 1, seq: 1 });
messageSchema.index({ project: 1, clientMsgId: 1 }, { unique: true, sparse: true });

const Message = mongoose.model("Message", messageSchema);
module.exports = Message;
