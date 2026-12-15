const registerUser = require("../services/auth.service");
const { emitToAdmin } = require("../utils/realtime");

const register = async (req, res, next) => {
  try {
    const { name, email, password, college } = req.body;
    const user = await registerUser(name, email, password, college);
    const session = await registerUser.buildSessionPayload(user);

    emitToAdmin(req, "users", { action: "created", userId: user._id });

    res.status(201).json({
      success: true,
      message: "Account created successfully.",
      ...session,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = register;
