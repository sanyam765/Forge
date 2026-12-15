const loginUser = require("../services/login.service");

const login = async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const result = await loginUser(email, password);
    res.status(200).json({ success: true, ...result });
  } catch (error) {
    next(error);
  }
};

module.exports = login;
