const { uploadSingle, uploadMultiple, upload } = require("../config/image.config");
const CollectionController = require("../controllers/item.controller");
imagesConfig = require("../config/image.config")
module.exports = (app) => {
  app.post("/api/items",uploadMultiple, CollectionController.createNewDoc);
  app.get("/api/items", CollectionController.findAllValidDocs);
  app.get("/api/mod/items", CollectionController.findAllDocsMod);
  app.get("/api/items/:id", CollectionController.findOneDoc);
  app.get("/api/mod/items/:id", CollectionController.findOneDocMod);
  app.put("/api/items/:id",uploadMultiple, CollectionController.updateExisitingDoc);
  app.put("/api/mod/items/:id",uploadMultiple, CollectionController.updateExisitingDocMod);
  app.delete("/api/items/:id", CollectionController.deleteOneDoc);
  app.delete("/api/mod/items/:id", CollectionController.deleteOneDocMod);
  app.get("/image/:filename" , imagesConfig.findImages)
  // app.post ('/api/items/uploadimg',upload.array("files",5),CollectionController.uploadImg);
} 