const mongoose = require("mongoose");
const allowedCategories =  ['T-Shirts', 'Shirts', 'Sweaters', 'Jeans', 'Trousers', 'Shorts', 
    'Jackets', 'Coats', 'Dresses', 'Skirts', 'Bags', 'Accessories', 'Activewear', 'Sleepwear', 
    'Swimwear', 'Kidswear', 'Babywear','Shoes', 'Sneakers', 
    'Heels', "Boots","Sandals"
];
const allowedTags = [ 'Eco-friendly',
    'Sustainable',
    'Vintage',
    'Minimal',
    'Streetwear',
    'Luxury',
    'Formal',
    'Casual',
    'Colorful',
    'Neutral',
    'Trendy',
    'Classic',
    '90s',
    'Y2K',
    'Preppy',
    'Boho',
    'Sporty',
    'Plus Size'];
const allowedGenders = ["Male", "Female", "Unisex"];
const allowedConditions = ['New with tags', 'Like new', 'Good', 'Acceptable'];
const allowedSizes = [
  "XXS",
  "XS",
  "S",
  "M",
  "L",
  "XL",
  "XXL",
]


const allowedAges = ['Baby', 'Child', 'Teen', 'Adult'];
const ItemSchema = new mongoose.Schema(
  {
    id: {
      type: mongoose.Schema.Types.ObjectId,
      default: function () {
        return this._id;
      }
    },
    title: {
      type: String,
      required: [true, "req-title"],
      minlength: [3, "minlength"],
      validate: {
        validator: (value) => value && value !== "undefined",  
      },
    },
    category: {
      type: String,
      required: [true, "req-category"],
      enum: {
        values: allowedCategories,
        message: "invalid-category",
      },
    },
    brand: {
      type: String,
      required: [true, "req-brand"],
      validate: {
        validator: (value) => value && value !== "undefined",
        message: "val-req",
      },
    },
    size: {
      type: String,
      required: [true, "req-size"],
      enum: {
        values: allowedSizes,
        message: "invalid-size",
      },
    },
     age: {
      type: String,
      required: [true, "req-age"],
      enum: {
        values: allowedAges,
        message: "invalid-age",
      },
    },
    condition: {
      type: String,
      required: [true, "req-condition"],
      enum: {
        values: allowedConditions,
        message: "invalid-condition",
      },
    },
    gender: {
      type: String,
      required: [true, "req-gender"],
      enum: {
        values: allowedGenders,
        message: "invalid-gender",
      },
    },


    tags: {
      type: [String],
      validate: [
        {
          validator: (tags) => Array.isArray(tags),
          message: "tags-must-be-array",
        },
        {
          validator: (tags) => tags.every(tag => allowedTags.includes(tag)),
          message: "invalid-tags",
        },  
      ],
    },
    previousOwners: {
      type: Number,
      min: [0, "must-be-positive"],
      validate: {
        validator: (v) => v === null || (Number.isInteger(v) && v >= 0),
        message: "must-be-positive-integer-or-null",
      },
      default: null
    },
    description: {
      type: String,
      required: [true, "req-description"],
      validate: {
        validator: (value) => value && value !== "undefined",
        message: "val-req",
      },
    },
    price: {
      type: Number,
      required: [true, "req-price"],
      validate: [
        {
          validator: (value) => typeof value === "number" && !isNaN(value),
          message: "Price must be a valid number",
        },
        {
          validator: (value) => value >= 0,
          message: "positive-price",
        },
        {
          validator: (value) => value < 100000,
          message: "limit-price",
        },
        {
          validator: (value) => Number(value.toFixed(2)) === value,
          message: "decimal-price",
        },
      ],
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    status: {
      type: String,
      default: "0",
      enum: {
        values: ["0", "1", "2", "3", "4","5"],
        // 0: pending, 1: validated, 2: rejected, 3: removed, 4:sold , 5: deleted
        message: "invalid-status",
      },
    },
    itemPics: {
      type: Array,
      required: [true, "req-images"],
      validate: {
        validator: (value) => Array.isArray(value) && value.length > 0,
        message: "No images provided",
      },
    },
      adminComment: {
      type: String,
      validate: {
        validator: function (value) {
          // if state is 2 (rejected), adminErrorComment must be present
          if (this.state === "2") {
            return typeof value === 'string' && value.trim().length > 0;
          }
          return true; // don't validate if not rejected
        },
        message: "adminErrorComment is required when state is 'rejected'",
      },
    },


  },
  { timestamps: true }
);

ItemSchema.pre("findOneAndUpdate", function (next) {
  const update = this.getUpdate();

  if (!update) {
    return next();
  }

  // Handle direct updates like { status: "x" }
  if (update.status && update.status !== "2") {
    update.adminComment = null;
  }

  // Handle $set updates like { $set: { status: "x" } }
  if (update.$set && update.$set.status && update.$set.status !== "2") {
    update.$set.adminComment = null;
  }

  // Apply the modified update back
  this.setUpdate(update);

  next();
});
const Item = mongoose.model("Item", ItemSchema);
module.exports = Item;
