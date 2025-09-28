
const Collection = require("../models/item");
const User = require("../models/user");
const fs = require("fs");
const Grid = require("gridfs-stream");
const jwt = require("jsonwebtoken");
require("dotenv").config();
 const allowedSizes = [
      "0-3M",
      "3-6M",
      "6-9M",
      "9-12M",
      "12-18M",
      "18-24M",
      "2-3Y",
      "3-4Y",
      "4-5Y",
      "5-6Y",
      "6-7Y",
      "7-8Y",
      "8-9Y",
      "9-10Y",
      "10-12Y",
      "12-14Y",
      "14-16Y",
      "16-18Y",
      "XXS",
      "XS",
      "S",
      "M",
      "L",
      "XL",
      "XXL",
    ];
module.exports.findAllValidDocs = async (req, res) => {
  try {
    const { userToken } = req.cookies;
    //  if (!userToken)
    //    {

    //   console.log("token not found", userToken);

    //     return res.status(400).json({ message: 'Token not found.' })

    // }
    console.log("cookies", JSON.stringify(req.cookies));
    const { sortField = "updatedAt", sortOrder = "desc" } = req.query;
    const sortOptions = { [sortField]: sortOrder === "ASC" ? 1 : -1 };
    // const limit = 9
    const { page = 0, limit = 6 } = req.query;
    const {
      age,
      gender,
      priceSort,
      sizeSort,
      maxP,
      minP,
      condition,
      tags,
      category,
      q,
      size,
    } = req.query;

    const parseMin = minP ? parseInt(minP) : undefined;

    const parseMax = maxP ? parseInt(maxP) : undefined;
    console.log(
      "this is category details =>",
      category,
      "q=>",
      q,
      "this is gender details =>",
      gender
    );

    const filters = { status: "1" };

    if (minP || maxP) {
      filters.price = {};
      if (minP) filters.price.$gte = parseMin;
      if (maxP) filters.price.$lte = parseMax;
    }

    // if (category) filters.category = category;
    if (gender) filters.gender = gender;
    if (age) filters.age = age;
    if (condition) filters.condition = condition;

    // if (tags) filters.tags = tags;
    let tagsArray = [];

    if (tags) {
      tagsArray = tags
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      console.log("tagsArray =>", tagsArray);
    }
    if (tagsArray.length > 0) {
      filters.tags = { $in: tagsArray };
    }
    




    let categoryArray = [];

    if (category) {
      categoryArray = category
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      console.log("categoryArray =>", categoryArray);
    }
    if (categoryArray.length > 0) {
      filters.category = { $in: categoryArray };
    }
    
    if (categoryArray.length > 0) {
      filters.category = { $in: categoryArray };
    }



    if (size) filters.size = size;
// let categoryArray = [];
// if (category) {
//       categoryArray = category
//         .split(",")
//         .map((t) => t.trim())
//         .filter(Boolean);
//       console.log("categoryArray =>", tagsArray);
//     }
//      if (categoryArray.length > 0) {
//       filters.tags = { $in: categoryArray };
//     }
    const sortings = {
      ...(priceSort && {
        price: priceSort === "ASC" ? 1 : priceSort === "DESC" ? -1 : null,
      }),
      //  ,...(sizeSort && {size:sizeSort  ==="ASC" ? 1 : sizeSort==="DESC" ? -1 : null})
      ...sortOptions,
    };

    console.log("this is sortings =>", JSON.stringify(sortings));
    // Add category filter if provided
    //  if (category) {
    //    filters.category = category;
    //   }
    //   if (gender){
    //     filters.gender = gender;
    //   }

    // Add keyword search filter if q is provided
    if (q) {
      filters.$or = [
        { title: { $regex: q, $options: "i" } },
        { description: { $regex: q, $options: "i" } },
      ];
    }
    console.log("this is filterss =>", JSON.stringify(filters));
    // if (!userToken) {
    //   return res.status(400).json({ message: 'Token not found.' })
    //   }

    const intKeys = ["minPrice", "maxPrice"];

    // const mongooseFilters = Object.fromEntries(
    //   Object.entries(filters)
    //     .filter(([key, value]) => value !== "") // remove empty strings
    //     .map(([key, value]) => {
    //       if (intKeys.includes(key)) {
    //         return [key, parseInt(value)];
    //       }
    //       return [key, value.toString()];
    //     })
    // );

    const mongooseFilters = Object.fromEntries(
      // Object.entries(filters).filter(([key, value]) =>key !== "maxPrice" && key !== "minPrice" && value !== "" && typeof value === "string").map(([key, value]) => [key, value.toString()])
      Object.entries(filters).filter(([_, value]) => value !== "")
    );

    console.log("mongoose filters =>", JSON.stringify(mongooseFilters));

    const pageNumber = parseInt(page) || 0;
    const pageSize = parseInt(limit) || 6;
    const sizeDirection = sizeSort === "DESC" ? -1 : 1;
    const priceDirection = priceSort === "DESC" ? -1 : 1;

    const pipeline = [];

    // Step 1: Apply filters
    pipeline.push({ $match: mongooseFilters });

    // Step 2: Size sort logic
    if (sizeSort === "ASC" || sizeSort === "DESC") {
     pipeline.push({
        $addFields: {
          size: { $ifNull: ["$size", ""] },
          sortIndex: { $indexOfArray: [allowedSizes, "$size"] },
          isCustomSize: { $cond: [{ $in: ["$size", allowedSizes] }, 0, 1] },
          numericSize: {
            $cond: {
              if: { $regexMatch: { input: "$size", regex: /^[0-9]+$/ } },
              then: { $toInt: "$size" },
              else: null,
            },
          },
        },
      });

      pipeline.push({
        $sort: {
          isCustomSize: sizeDirection,
          sortIndex: sizeDirection,
          numericSize: sizeDirection,
          _id: 1,
        },
      });
    }

    // Step 3: Price sort logic
    if (priceSort === "ASC" || priceSort === "DESC") {
      pipeline.push({
        $sort: {
          price: priceDirection,
          _id: 1, // tiebreaker for price sorting
        },
      });
    }
    // |or mo price no size |
    // Step 4: Default sort if no price or size sort is provided
    else {
      pipeline.push({ $sort: { createdAt: -1 } }); // Sort by createdAt as a fallback
    }

    // Step 5: Pagination
    pipeline.push({ $skip: pageNumber * pageSize }, { $limit: pageSize });

    // Execute the aggregation pipeline

    //   const pipeline = [{ $match: mongooseFilters }];

    // // 3. Add custom sort field for status if needed
    // if (sizeSort === "ASC" || sizeSort === "DESC") {
    //   pipeline.push({
    //     $addFields: {
    //       sortIndex: { $indexOfArray: [allowedSizes, "$size"] }
    //     }
    //   });
    //   pipeline.push({
    //     $sort: {
    //       sortIndex: sizeSort === "DESC" ? -1 : 1,
    //       _id: 1
    //     }
    //   });
    // } else if (priceSort === "ASC" || priceSort === "DESC") {
    //   pipeline.push({
    //     $sort: {
    //       price: priceSort === "DESC" ? -1 : 1,
    //       _id: 1
    //     }
    //   });
    // } else {
    //   // Default sort by createdAt DESC
    //   pipeline.push({ $sort: { createdAt: -1 } });
    // }

    // // 4. Pagination
    // pipeline.push(
    //   { $skip: page * limit },
    //   { $limit: parseInt(limit) }
    // );
    //   Collection.find(mongooseFilters)
    //   .sort(sortings)

    //   .skip(page * limit)

    //   .limit(limit)
    //   .then((docs) => {
    // // ✅ No sort applied
    // return res.json(docs);
    //   })
    //   .catch((err) => res.json(err));
    const results = await Collection.aggregate(pipeline);
    res.json(results);
  } catch (err) {
    console.error("Aggregation error:", err);
    res
      .status(500)
      .json({ message: "Internal server error", error: err.message });
  }
};


module.exports.findOneDoc = async (req, res) => {
  const { userToken } = req.cookies;
  if (!userToken) {
    return res.status(400).json({ message: "Token not found." });
  }
  const token = jwt.verify(userToken, process.env.jwt);
  // const filter = isOwner ? {} : { status: "1" }; // Only return active items for non-owners
  Collection.findById(req.params.id)
    .populate({
      path: "user",
      select: "profilePic fName lName email id",
    })
    .then((doc) => {
      if (!doc) {
        return res.status(404).json({ message: "Document not found" });
      }
      console.log("doc", doc);
      console.log("token.id", token.id);
      console.log("doc.user.id", doc.user.id.toString());
      const isOwner = token.id === doc.user.id.toString();

      if (
        doc.status !== "5" &&                
        doc.status !== "3" &&
        (isOwner || doc.status == "1")
      ) {
        return res.json(doc);
      }
      res.json("This item is not available for viewing.");
    })
    .catch((err) => res.json(err));
};
module.exports.findOneDocMod = async (req, res) => {
    try {

    

  const { userToken } = req.cookies;
  if (!userToken) {
    console.log("token not found in findOneDocMod")
    return res.status(400).json({ message: "Token not found." });
  }
  const decodedToken = jwt.verify(userToken, process.env.jwt);

    const loggedadmin = decodedToken.isAdmin;
    
  if (!loggedadmin) {
    return res.status(403).json({ message: "You are not authorized to delete this user." });
  }  // const filter = isOwner ? {} : { status: "1" }; // Only return active items for non-owners
  Collection.findById(req.params.id)
    .populate({
      path: "user",
      select: "profilePic fName lName email id",
    })
    .then((doc) => {
      if (!doc) {
        return res.status(404).json({ message: "Document not found" });
      }
      console.log("doc", doc);
      console.log("token.id", token.id);
      console.log("doc.user.id", doc.user.id.toString());
      const isOwner = token.id === doc.user.id.toString();

      if (
        doc.status !== "5" &&
        (isOwner || doc.status !== "4")
      ) {
        return res.json(doc);
      }
      res.json("This item is not available for viewing.");
    })
    .catch((err) => res.json(err));}
    catch (err) {
        console.error("Error during image upload:", err);
        res.status(500).json({ message: "Internal server error", error: err.message });
    }
};


module.exports.findAllDocsMod = async (req, res) => {
  try {
    const { userToken } = req.cookies;
     const decodedToken = jwt.verify(userToken, process.env.jwt);

    const loggedadmin = decodedToken.isAdmin;
    
  if (!loggedadmin) {
    return res.status(403).json({ message: "You are not authorized to delete this user." });
  }
    const {
      sortField = "updatedAt",
      sortOrder = "desc",
      page = 0,
      limit = 5,
      gender,
      priceSort,
      sizeSort,
      maxP,
      minP,
      condition,
      tags,
      category,
      q,
      size,
    } = req.query;



    const filters = {};

    if (minP || maxP) {
      filters.price = {};
      if (minP) filters.price.$gte = parseInt(minP);
      if (maxP) filters.price.$lte = parseInt(maxP);
    }

    if (category) filters.category = category;
    if (gender) filters.gender = gender;
    if (condition) filters.condition = condition;
    if (tags) filters.tags = tags;
    if (size) filters.size = size;
      filters.status = { $ne: "5" };

    if (q) {
      filters.$or = [
        { title: { $regex: q, $options: "i" } },
        { description: { $regex: q, $options: "i" } },
      ];
    }

    const pageNumber = parseInt(page);
    const pageSize = parseInt(limit);

    // Fetch data
    let items = await Collection.find(filters)
      .populate("user", "profilePic fName lName email _id")
      .lean(); // lean for faster read & manual sorting

    // Manual size sort
    if (sizeSort === "ASC" || sizeSort === "DESC") {
      items.sort((a, b) => {
        const indexA = allowedSizes.indexOf(a.size);
        const indexB = allowedSizes.indexOf(b.size);
        return (sizeSort === "ASC" ? 1 : -1) * (indexA - indexB);
      });
    } else {
      // Default sort
      const dir = sortOrder === "ASC" ? 1 : -1;
      items.sort((a, b) => {
        if (a[sortField] < b[sortField]) return -1 * dir;
        if (a[sortField] > b[sortField]) return 1 * dir;
        return 0;
      });
    }

    const total = items.length;
    const paginated = items.slice(
      pageNumber * pageSize,
      (pageNumber + 1) * pageSize
    );

    res.set(
      "Content-Range",
      `items ${pageNumber * pageSize}-${
        pageNumber * pageSize + paginated.length - 1
      }/${total}`
    );
    res.set("Access-Control-Expose-Headers", "Content-Range");

    res.json(paginated);
  } catch (err) {
    console.error("Error:", err);
    res
      .status(500)
      .json({ message: "Internal server error", error: err.message });
  }
};
module.exports.findAllDocsMod0 = async (req, res) => {
  try {
    const { userToken } = req.cookies;

    console.log("cookies", JSON.stringify(req.cookies));
    const { sortField = "updatedAt", sortOrder = "desc" } = req.query;
    const sortOptions = { [sortField]: sortOrder === "ASC" ? 1 : -1 };
    // const limit = 9
    const { page = 0, limit = 5 } = req.query;
    const {
      gender,
      priceSort,
      sizeSort,
      maxP,
      minP,
      condition,
      tags,
      category,
      q,
      size,
    } = req.query;

    const parseMin = minP ? parseInt(minP) : undefined;

    const parseMax = maxP ? parseInt(maxP) : undefined;
    console.log(
      "this is category details =>",
      category,
      "q=>",
      q,
      "this is gender details =>",
      gender
    );

    const filters = {};

    if (minP || maxP) {

      filters.price = {};
      if (minP) filters.price.$gte = parseMin;
      if (maxP) filters.price.$lte = parseMax;
    }

    if (category) filters.category = category;
    if (gender) filters.gender = gender;
    if (condition) filters.condition = condition;
    if (tags) filters.tags = tags;
    if (size) filters.size = size;

    const sortings = {
      ...(priceSort && {
        price: priceSort === "ASC" ? 1 : priceSort === "DESC" ? -1 : null,
      }),
      ...sortOptions,
    };

    console.log("this is sortings =>", JSON.stringify(sortings));
    if (q) {
      filters.$or = [
        { title: { $regex: q, $options: "i" } },
        { description: { $regex: q, $options: "i" } },
      ];
    }
    console.log("this is filterss =>", JSON.stringify(filters));

    const intKeys = ["minPrice", "maxPrice"];

    const mongooseFilters = Object.fromEntries(
      Object.entries(filters)
        .filter(
          ([key, value]) =>
            key !== "maxPrice" &&
            key !== "minPrice" &&
            value !== "" &&
            typeof value === "string"
        )
        .map(([key, value]) => [key, value.toString()])
    );

    console.log("mongoose filters =>", JSON.stringify(mongooseFilters));
    const pageNumber = parseInt(page) || 0;
    const pageSize = parseInt(limit) || 6;
    const sizeDirection = sizeSort === "DESC" ? -1 : 1;
    const priceDirection = priceSort === "DESC" ? -1 : 1;

    const pipeline = [];

    // Step 1: Apply filters
    pipeline.push({ $match: mongooseFilters });

    // Step 2: Size sort logic
    if (sizeSort === "ASC" || sizeSort === "DESC") {
      pipeline.push({
        $addFields: {
          size: { $ifNull: ["$size", ""] },
          sortIndex: { $indexOfArray: [allowedSizes, "$size"] },
          isCustomSize: { $cond: [{ $in: ["$size", allowedSizes] }, 0, 1] },
          numericSize: {
            $cond: {
              if: { $regexMatch: { input: "$size", regex: /^[0-9]+$/ } },
              then: { $toInt: "$size" },
              else: null,
            },
          },
        },
      });

      pipeline.push({
        $sort: {
          isCustomSize: sizeDirection,
          sortIndex: sizeDirection,
          numericSize: sizeDirection,
          _id: 1,
        },
      });
    }

    if (priceSort === "ASC" || priceSort === "DESC") {
      pipeline.push({
        $sort: {
          price: priceDirection,
          _id: 1, // tiebreaker for price sorting
        },
      });
    } else {
      pipeline.push({ $sort: { createdAt: -1 } }); // Sort by createdAt as a fallback
    }

    pipeline.push({ $skip: pageNumber * pageSize }, { $limit: pageSize });

    const results = await Collection.aggregate(pipeline);
    const total = await Collection.countDocuments();

    res.set(
      "Content-Range",
      `items ${page * limit}-${page * limit + results.length - 1}/${total}`
    );
    res.set("Access-Control-Expose-Headers", "Content-Range"); // Important for React Admin to access header

    res.json(results);
  } catch (err) {
    console.error("Aggregation error:", err);
    res
      .status(500)
      .json({ message: "Internal server error", error: err.message });
  }
};

module.exports.createNewDoc = async (req, res) => {
  try {

  
  const { userToken } = req.cookies;
  if (!userToken) {
    return res.status(400).json({ message: "Token not found." });
  } 
 const decodedToken = jwt.verify(userToken, process.env.jwt);
    const loggedId = decodedToken.id;


  console.log("THIS IS REQ FILE =====>", req.files);
  console.log("THIS IS REQ BODY =====>", { ...req.body });
  let files = req.files;
  let userId = req.body.user;

   const imageUrls =
     files &&
    files.length > 0 &&
    await files.map((file) => ({
    url: `${process.env.PUBLIC_URL}/image/${file.filename}`,
    }));

  
  // if (files && files.length > 0) {
  // const imageUrls = await files.map(file => ({
  //   url: `${process.env.PUBLIC_URL}/image/${file.filename}`
  // }));
  // console.log("imgs",imageUrls)

  // const tags = JSON.parse(req.body.tags || '[]'); // if JSON string
  // or
  // const tags = req.body.tags; // if plain text
  // let tagsArray = []
    console.log("decodedToken.id",loggedId,"userId",userId)    
  if (loggedId == userId) {
    Collection.create({ ...req.body, itemPics: imageUrls })
      .then((newDoc) => {
        itemId = newDoc._id;
        res.json(newDoc);
        console.log("item id ==>", itemId, "user id ==>", userId);
        User.findOneAndUpdate(
          { _id: userId },
          { $push: { itemsHistory: newDoc._id } }
        ).then((res) => console.log(res));
      })
      .catch((err) => {
        console.log(err);
        res.status(500).json(err);
      });
  }
  if (decodedToken.id != userId) {
    res
      .status(404)
      .json({ mmessage: "ID's don't match, please login with your account" });
  }
  }
    catch (err) {
        console.error("Error during image upload:", err);
        res.status(500).json({ message: "Internal server error", error: err.message });
    }
};

module.exports.updateExisitingDoc = async (req, res) => {
    try {

  const { userToken } = req.cookies;
  console.log("inside update doc")
  if (!userToken) {
    return res.status(400).json({ message: "Token not found." });
  }
  const decodedToken = jwt.verify(userToken, process.env.jwt);
  
    const loggedId = decodedToken.id;
    const targetId = req.body.user;

    const isOwner = loggedId === targetId;
    if (!isOwner) {
      return res.status(403).json({ message: "You are not authorized to edit this user." });
    }

  console.log("THIS IS REQ FILE update =====>", req.files);
  console.log("THIS IS REQ BODY update =====>", req.body);
  console.log("THIS IS REQ BODY PICS =====>", req.body.itemPics);
  const files = req.files;
  // const oldPics = req.body.itemPics
  let oldPics = [];
if (req.body?.itemPics) {
  
    oldPics = JSON.parse(req.body.itemPics);
  } 
  let imageUrls = [];
  
  // if (req.body.itemPics) {
  //  imageUrls =
  //   files &&
  //   files.length > 0 &&
  //   files.map((file) => ({
  //   url: `${process.env.PUBLIC_URL}/image/${file.filename}`,
  //   }));

  let combinedPics = oldPics;

 if (files && files.length > 0) {
    imageUrls = files.map(file => ({
     url: `${process.env.PUBLIC_URL}/image/${file.filename}`
   }));
   combinedPics = [...oldPics, ...imageUrls];
   }
  console.log("image urls ===>", imageUrls);


  Collection.findOneAndUpdate(
    { _id: req.params.id },
    {
      ...req.body,
      status: "0",
      // ...(files && files.length > 0
      //   ? { itemPics: imageUrls }
      //   : { itemPics: oldPics }),
      itemPics: combinedPics

    }
  )
    .then((updatedDoc) => {
      res.json(updatedDoc);
    })

    .catch((err) => {
      console.log("error in updateExisitingDoc", err);
      res.status(500).json(err);
    });
    }
    catch (err) {
        console.error("Error during image upload:", err);
        res.status(500).json({ message: "Internal server error", error: err.message });
    }    
};

module.exports.updateExisitingDocMod = async (req, res) => {
    try {

  const { userToken } = req.cookies;
  console.log("inside mod item")
  if (!userToken) {
    return res.status(400).json({ message: "Token not found." });
  }
    const decodedToken = jwt.verify(userToken, process.env.jwt);

    const loggedadmin = decodedToken.isAdmin;
    
  if (!loggedadmin) {
    return res.status(403).json({ message: "You are not authorized to delete this user." });
  }
  console.log("THIS IS REQ FILE update =====>", req.files);
  console.log("THIS IS REQ BODY update =====>", req.body);
  console.log("THIS IS REQ BODY PICS =====>", req.body.itemPics);
  const files = req.files;
  // const oldPics = req.body.itemPics
let oldPics = [];

if (req.body.itemPics) {
let oldPics = Array.isArray(req.body.itemPics) ? req.body.itemPics : []
;} 
 const imageUrls =
    files &&
    files.length > 0 &&
    files.map((file) => ({
    url: `${process.env.PUBLIC_URL}/image/${file.filename}`,
    }));
  console.log("image urls ===>", imageUrls);

  let combinedPics = oldPics;

if (files && files.length > 0) {
  const imageUrls = files.map(file => ({
    url: `${process.env.PUBLIC_URL}/image/${file.filename}`   //:x
  }));
  combinedPics = [...oldPics, ...imageUrls];
}

  Collection.findOneAndUpdate(
    { _id: req.params.id },
    {
      ...req.body,
      // ...(files && files.length > 0
      //   ? { itemPics: imageUrls }
      //   : { itemPics: oldPics }),
    ...(combinedPics && combinedPics.length > 0 ? { itemPics: combinedPics } : {})

    }
  )
    .then((updatedDoc) => {
      res.json(updatedDoc);
    })

    .catch((err) => {
      console.log("error in updateExisitingDoc", err);
      res.status(500).json(err);
    });}
    catch (err) {
      console.error("Error during image upload:", err);
      res.status(500).json({ message: "Internal server error", error: err.message });
    }

};
// module.exports.updateExisitingDocMod = (req, res) => {
//   const { userToken } = req.cookies;
//   // if (!userToken) {
//   //   return res.status(400).json({ message: "Token not found." });
//   // }
//   // console.log("THIS IS REQ FILE update =====>", req.files);
//   // console.log("THIS IS REQ BODY update =====>", req.body);
//   // console.log("THIS IS REQ BODY PICS =====>", req.body.itemPics);
//   const files = req.files;
//   // const oldPics = req.body.itemPics
//   const oldPics =
//     req.body.itemPics && typeof req.body.itemPics === "string"
//       ? JSON.parse(req.body.itemPics)
//       : req.body.itemPics;
//   const imageUrls =
//     files &&
//     files.length > 0 &&
//     files.map((file) => ({
//     url: `${process.env.PUBLIC_URL}/image/${file.filename}`,
//     }));
//   console.log("image urls ===>", imageUrls);
//    let combinedPics = oldPics;

// if (files && files.length > 0) {
//   const imageUrls = files.map(file => ({
//     url: `${process.env.PUBLIC_URL}/image/${file.filename}`
//   }));
//   combinedPics = [...oldPics, ...imageUrls];
// }

//   Collection.findOneAndUpdate(
//     { _id: req.params.id },
//     {
//       ...req.body,
//       // ...(files && files.length > 0 ? { itemPics: imageUrls } : {}),
//        itemPics: combinedPics
//     }
//   )
//     .then((updatedDoc) => {
//       res.json(updatedDoc);
//     })
//     .catch((err) => {
//       console.log("error in updateExisitingDocMod", err);
//       res.status(500).json(err);
//     });
// };

// DELETE
module.exports.deleteOneDoc = async (req, res) => {
    try {

  const { userToken } = req.cookies;
    const { user } = req.query;
  if (!userToken) {
    return res.status(400).json({ message: "Token not found." });
  }
    const item = await Collection.findById(req.params.id)
    if (!item) {
      return res.status(404).json({ message: "Document not found" });
    }
    const targetId = item && item.user && item.user.toString() || "" ;
  
  const decodedToken = jwt.verify(userToken, process.env.jwt);
    const loggedId = decodedToken.id;
    
    const isOwner = loggedId === targetId;
    console.log("loggedId", loggedId, "targetId", targetId);
    console.log("req.body", req.body);
    console.log("isOwner", isOwner);
    if (!isOwner) {
      return res.status(403).json({ message: "You are not authorized to edit this user." });
    }
  // console.log("THIS IS REQ FILE update =====>", req.files);
  // console.log("THIS IS REQ BODY update =====>", req.body);
  // console.log("THIS IS REQ BODY PICS =====>", req.body.itemPics);
  // const files = req.files;
  // const imageUrls =
  //   files &&
  //   files.length > 0 &&
  //   files.map((file) => ({
  //   url: `${process.env.PUBLIC_URL}/image/${file.filename}`,
  //   }));
  // console.log("image urls ===>", imageUrls);
  Collection.findOneAndUpdate(
    { _id: req.params.id },
    {
      status: "3",
    }
  )
    .then((updatedDoc) => {
      res.status(200).   
      json("document removed successfully");
    })
    .catch((err) => {
      console.log("error in updateExisitingDoc", err);
      res.status(500).json(err);
    });
    }

    catch (err) {
      console.error("Error during image upload:", err);
      res.status(500).json({ message: "Internal server error", error: err.message });
    }
};

module.exports.deleteOneDocMod  = async (req, res) => {
    try {

  const { userToken } = req.cookies;
  if (!userToken) {
    return res.status(400).json({ message: "Token not found." });
  }

    const decodedToken = jwt.verify(userToken, process.env.jwt);

    const loggedadmin = decodedToken.isAdmin;
    
  if (!loggedadmin) {
    return res.status(403).json({ message: "You are not authorized to delete this user." });
  }
  // const targetId = req.params.id;
    // const isOwner = loggedId === targetId;

   Collection.findOneAndUpdate(
    { _id: req.params.id },
    {
      ...req.body,
      status: "5",
    }
  )
    .then((updatedDoc) => {
      res.json("document deleted successfully");
    })
    .catch((err) => {
      console.log("error in updateExisitingDoc", err);
      res.status(500).json(err);
    });
    }
    catch (err) {
      console.error("Error during deletion:", err);
      res.status(500).json({ message: "Internal server error", error: err.message });
    }
  // Soft delete by setting status to "5"
  // Collection.findOneAndUpdate(
  //   { _id: req.params.id },
  //   { status: "5" }
  // )
  //   .then((updatedDoc) => {
  //     res.json(updatedDoc);
  //   })
  //   .catch((err) => res.json(err));

  // Hard delete
  // Collection.deleteOne({ _id: req.params.id })
  //   .then((DeletedDoc) => {
  //     res.json(DeletedDoc);
  //   })
  //   .catch((err) => res.json(err));
};

module.exports.uploadImg =  async (req, res) => {
    try {

  // console.log('THIS IS REQ BODY  =====>',req.body);
  console.log("THIS IS REQ FILE =====>", req.files);
  console.log("THIS IS REQ BODY =====>", req.body);
  let files = req.files;
  let paths = [];
  if (files) {
    files.forEach((file) => {
    // url: `${process.env.PUBLIC_URL}/image/${file.filename}`,
    });
      // paths.push(`${process.env.PUBLIC_URL}/image/${file.filename}`);

  } else {
    files.forEach((path) => {
      req.body.itemPics.push(path);
    });
  }
  Collection.create({ itemPics: paths, ...req.body })
    .then((newDoc) => {
      res.json(newDoc);
    })
    .catch((err) => res.status(500).json(err));
    }
    catch (err) {
      console.error("Error during image upload:", err);
      res.status(500).json({ message: "Internal server error", error: err.message });
    }
  // Save the document to the database
};

// module.exports.uploa upload.single('image'), async (req, res) => {
//   const { filename, path } = req.file;
//   const newImage = new Image({ filename, path });
//   await newImage.save();
//   res.send('Image uploaded successfully');
// }
