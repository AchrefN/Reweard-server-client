// // models/order.js
// const mongoose = require('mongoose');

// const OrderItemSchema = new mongoose.Schema(
//   {
//     itemId: { type: mongoose.Schema.Types.ObjectId, ref: 'item', required: true }, // matches ../models/item
//     title: { type: String, required: true },
//     unitPrice: { type: Number, required: true }, // cents
//     quantity: { type: Number, default: 1, min: 1 },
//   },
//   { _id: false }
// );

// const OrderSchema = new mongoose.Schema(
//   {
//     user: { type: mongoose.Schema.Types.ObjectId, ref: 'user', required: true },
//     items: { type: [OrderItemSchema], required: true },
//     subtotal: { type: Number, required: true }, // cents
//     tax: { type: Number, default: 0 },          // cents
//     shipping: { type: Number, default: 0 },     // cents
//     total: { type: Number, required: true },    // cents
//     currency: { type: String, default: 'usd' },
//     status: { type: String, enum: ['created', 'paid', 'canceled', 'refunded'], default: 'created' },
//     stripeSessionId: { type: String },
//     stripePaymentIntentId: { type: String },
//   },
//   { timestamps: true }
// );

// module.exports = mongoose.model('order', OrderSchema);