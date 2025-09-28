const CollectionController = require("../controllers/user.controller");
const { uploadSingle, uploadMultiple } = require("../config/image.config");

upload = require("../config/image.config");

module.exports = (app) => {
  app.post("/api/register", CollectionController.register);
  app.post("/api/login", CollectionController.login);
  app.post("/api/logout", CollectionController.logout);
  app.get("/api/users/logged", CollectionController.getLoggedUser);
  app.get("/api/users", CollectionController.findAllUsers);
  app.put("/api/users/:id", uploadSingle, CollectionController.editUser);
  app.delete("/api/users/:id", CollectionController.deleteUser);
  app.get("/api/users/:id", CollectionController.findOneUserById);
  app.post("/api/mod/register", CollectionController.registerMod);
  app.post("/api/mod/login", CollectionController.loginMod);
  app.post("/api/mod/logout", CollectionController.logoutMod);
  app.get("/api/mod/users/logged", CollectionController.getLoggedUserMod);
  app.get("/api/mod/users", CollectionController.findAllUsersMod);
  app.put("/api/mod/users/:id", uploadSingle, CollectionController.editUserMod);
  app.delete("/api/mod/users/:id", CollectionController.deleteUserMod);
  app.get("/api/mod/users/:id", CollectionController.findOneUserByIdMod);
  app.post("/api/reset-password/:token", CollectionController.resetPassword);
  app.get(
    "/api/change-password/:token",
    CollectionController.validateResetToken
  );
  app.post("/api/forgot-password", CollectionController.forgotPassword);
  app.put("/api/update-password", CollectionController.updatePassword);

  app.post("/api/verify-email/:token", CollectionController.verifyEmail);
  app.post(
    "/api/resend-verification",
    CollectionController.resendVerificationEmail
  );

  app.put(
    "/api/verify-email-change/:token",
    CollectionController.verifyEmailChange
  );
  app.post("/api/cancel-email-change", CollectionController.cancelEmailChange);
};

// module.exports.findAllDocs = (req, res) => {
//   Collection.find()
//   .then((docs) => {
//     res.json(docs);
//   })
//   .catch((err) => res.json(err));
// };
