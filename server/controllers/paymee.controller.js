const axios = require('axios');
const Item = require("../models/item");
const User = require("../models/user");
const jwt = require("jsonwebtoken");

const PAYMEE_CONFIG = {
  baseURL: process.env.PAYMEE_BASE_URL || 'https://sandbox.paymee.tn',
  apiKey: process.env.PAYMEE_API_KEY,
  merchant: process.env.PAYMEE_MERCHANT,
};

module.exports = {
  // Create payment for single item
  // createPayment: async (req, res) => {
  //   try {
  //     const { userToken } = req.cookies;
  //     if (!userToken) {
  //       return res.status(400).json({ message: "Token not found." });
  //     }

  //     const decodedToken = jwt.verify(userToken, process.env.jwt);
  //     const { itemId, quantity = 1 } = req.body;

  //     const item = await Item.findById(itemId);
  //     if (!item || item.status !== "1") {
  //       return res.status(404).json({ message: "Item not available for purchase" });
  //     }

  //     const totalAmount = item.price * quantity;
  //     const reference = `ORDER_${Date.now()}_${item._id}`;
      
  //     const paymentData = {
  //       vendor: PAYMEE_CONFIG.merchant,
  //       amount: totalAmount,
  //       note: `Achat: ${item.title}`,
  //       first_name: decodedToken.fName,
  //       last_name: decodedToken.lName,
  //       email: decodedToken.email,
  //       phone: decodedToken.phone || '+21600000000',
  //       // return_url: `${process.env.PAYMEE_RETURN_URL}?token={token}&success=true`,
  //       // cancel_url: `${process.env.PAYMEE_CANCEL_URL}?token={token}&success=false`,
  //       order_id: reference,
  //       currency: "TND"
  //     };

  //     const response = await axios.post(
  //       `${PAYMEE_CONFIG.baseURL}/api/v2/payments/create`,
  //       paymentData,
  //       {
  //         headers: {
  //           'Authorization': `Token ${PAYMEE_CONFIG.apiKey}`,
  //           'Content-Type': 'application/json'
  //         }
  //       }
  //     );

  //     // Save payment reference
  //     await User.findByIdAndUpdate(decodedToken.id, {
  //       $push: {
  //         pendingPayments: {
  //           paymentToken: response.data.token,
  //           reference: reference,
  //           item: itemId,
  //           quantity: quantity,
  //           amount: totalAmount,
  //           createdAt: new Date()
  //         }
  //       }
  //     });

  //     res.json({
  //       success: true,
  //       paymentUrl: response.data.url,
  //       token: response.data.token,
  //       reference: reference
  //     });

  //   } catch (error) {
  //     console.error('Paymee error:', error.response?.data || error.message);
  //     res.status(500).json({ 
  //       success: false,
  //       error: error.response?.data || error.message
  //     });
  //   }
  // },

 createPayment : async (req, res) => {
  try {
    const { userToken } = req.cookies;
    if (!userToken) {
      return res.status(400).json({ message: "Token not found." });
    }

    const decodedToken = jwt.verify(userToken, process.env.jwt);
    const { itemId, quantity = 1 } = req.body;

    const item = await Item.findById(itemId);
    if (!item || item.status !== "1") {
      return res.status(404).json({ message: "Item not available for purchase" });
    }
          const loggedId = decodedToken.id;

      const loggedUser = await User.findById(loggedId)
      console.log("logged user:", loggedId, "loggedUser:", JSON.stringify(loggedUser));

    const totalAmount = item.price * quantity;
    const reference = `ORDER_${Date.now()}_${item._id}`;
    
    const paymentData = {
      vendor: 3958, // Your merchant number
      amount: totalAmount,
      note: `Achat: ${item.title}`,
      first_name: loggedUser.fName,
      last_name: loggedUser.lName,
      email: loggedUser.email,
      phone: loggedUser.phone || '+21600000000',
      // return_url: `${process.env.PAYMEE_RETURN_URL}?token={token}&success=true`,
      // cancel_url: `${process.env.PAYMEE_CANCEL_URL}?token={token}&success=false`,
      webhook_url: `${process.env.PAYMEE_WEBHOOK_URL}`,
      order_id: reference,
      currency: "TND"
    };

    console.log('Sending to Paymee:', JSON.stringify(paymentData, null, 2));

    // Make request to Paymee
    const response = await axios.post(
      'https://sandbox.paymee.tn/api/v2/payments/create',
      paymentData,
      {
        headers: {
          'Authorization': 'Token b26e5c2782d0510b841b9868c5585a5cc91a011e',
          'Content-Type': 'application/json',
          // 'Accept': 'application/json'
        },
        timeout: 30000
      }
    );

    console.log('  FULL response:', JSON.stringify(response.data, null, 2));

    // ✅ FIX: Paymee returns token but not URL - we need to construct it
    if (response.data && response.data.data && response.data.data.token) {
      const paymentToken = response.data.data.token;
      
      // ✅ CONSTRUCT the payment URL manually
      const paymentUrl = `https://sandbox.paymee.tn/gateway/${paymentToken}`;
      
      console.log('Constructed payment URL:', paymentUrl);

      // Save payment reference
      await User.findByIdAndUpdate(decodedToken.id, {
        $push: {
          pendingPayments: {
            paymentToken: paymentToken,
            reference: reference,
            item: itemId,
            quantity: quantity,
            amount: totalAmount,
            createdAt: new Date()
          }
        }
      });

      // ✅ SUCCESS: Return the constructed payment URL
      res.json({
        success: true,
        paymentUrl: paymentUrl,
        token: paymentToken,
        reference: reference
      });

    } else {
      console.error('No token found in Paymee response:', response.data);
      throw new Error('Paymee did not return a payment token');
    }

  } catch (error) {
    console.error('Paymee creation error:', {
      message: error.message,
      response: error.response?.data,
      status: error.response?.status
    });

    res.status(500).json({ 
      success: false,
      error: error.response?.data || error.message
    });
  }
},

  // Create payment for multiple items (cart)
  createCartPayment: async (req, res) => {
    try {
      const { userToken } = req.cookies;
      if (!userToken) {
        return res.status(400).json({ message: "Token not found." });
      }

      const decodedToken = jwt.verify(userToken, process.env.jwt);
      const { items } = req.body; // Array of { itemId, quantity }
      const loggedId = decodedToken.id;
      const loggedUser = await User.findById(loggedId)
      console.log("logged user:", loggedId);
      let totalAmount = 0;
      let itemsDetails = [];
      let note = 'Achat de plusieurs articles:\n';

      // Validate all items and calculate total
      for (const cartItem of items) {
        const item = await Item.findById(cartItem.itemId);
        if (!item || item.status !== "1") {
          return res.status(404).json({ message: `Item ${cartItem.itemId} not available` });
        }

        const itemTotal = item.price * cartItem.quantity;
        totalAmount += itemTotal;
        
        itemsDetails.push({
          itemId: item._id,
          quantity: cartItem.quantity,
          price: item.price,
          total: itemTotal
        });

        note += `- ${item.title} x${cartItem.quantity}: ${itemTotal} TND\n`;
      }

      // Generate unique reference
      const reference = `CART_${Date.now()}_${decodedToken.id}`;
      
      const paymentData = {
        vendor: PAYMEE_CONFIG.merchant,
        amount: totalAmount,
        note: note,
        first_name: loggedUser.fName,
        last_name: loggedUser.lName,
        email: loggedUser.email,
        phone: loggedUser.phone || '+21600000000',
        // return_url: `${process.env.PAYMEE_RETURN_URL}?token={token}&success=true`,
        // cancel_url: `${process.env.PAYMEE_CANCEL_URL}?token={token}&success=false`,
        webhook_url: `${process.env.PAYMEE_WEBHOOK_URL}`,
        order_id: reference,
        currency: "TND"
      };

      const response = await axios.post(
        `${PAYMEE_CONFIG.baseURL}/api/v2/payments/create`,
        paymentData,
        {
          headers: {
            'Authorization': `Token ${PAYMEE_CONFIG.apiKey}`,
            'Content-Type': 'application/json'
          }
        }
      );

      // Save cart payment reference
      await User.findByIdAndUpdate(decodedToken.id, {
        $push: {
          pendingPayments: {
            paymentToken: response.data.token,
            reference: reference,
            items: itemsDetails,
            amount: totalAmount,
            createdAt: new Date()
          }
        }
      });

      res.json({
        success: true,
        paymentUrl: response.data.url,
        token: response.data.token,
        reference: reference,
        amount: totalAmount,
        itemsCount: items.length
      });

    } catch (error) {
      console.error('Cart payment error:', error.response?.data || error.message);
      res.status(500).json({ 
        success: false,
        error: error.response?.data || error.message
      });
    }
  },

  // Fucking handleWebhook - Paymee notification endpoint
  handleWebhook: async (req, res) => {
    try {
      console.log('🪝 Webhook received:', req.body);
      
      const { token, status, order_id, amount } = req.body;

      // Find the payment in database
      const user = await User.findOne({
        'pendingPayments.reference': order_id
      });

      if (!user) {
        console.error('❌ Payment not found in database:', order_id);
        return res.status(404).json({ error: 'Payment not found' });
      }

      const pendingPayment = user.pendingPayments.find(p => p.reference === order_id);

      if (status === 'PAID') {
        console.log('✅ Payment successful for:', order_id);
        
        // Process single item purchase
        if (pendingPayment.item) {
          await Item.findByIdAndUpdate(pendingPayment.item, { 
            status: "4", // sold
            soldAt: new Date(),
            soldTo: user._id
          });
        }
        
        // Process cart purchase
        if (pendingPayment.items && pendingPayment.items.length > 0) {
          for (const item of pendingPayment.items) {
            await Item.findByIdAndUpdate(item.itemId, { 
              status: "4",
              soldAt: new Date(),
              soldTo: user._id
            });
          }
        }

        // Move to purchase history
        await User.findByIdAndUpdate(user._id, {
          $pull: { pendingPayments: { reference: order_id } },
          $push: {
            purchaseHistory: {
              items: pendingPayment.items || [{ itemId: pendingPayment.item, quantity: pendingPayment.quantity }],
              purchasedAt: new Date(),
              amount: amount,
              paymentToken: token,
              status: 'completed',
              reference: order_id,
              processedVia: 'webhook'
            }
          }
        });

        console.log(`✅ Payment ${order_id} processed via webhook`);

      } else if (['CANCELED', 'FAILED', 'EXPIRED'].includes(status)) {
        console.log('❌ Payment failed for:', order_id, 'Status:', status);
        
        // Remove from pending payments
        await User.findByIdAndUpdate(user._id, {
          $pull: { pendingPayments: { reference: order_id } },
          $push: {
            purchaseHistory: {
              status: 'failed',
              failureReason: status,
              reference: order_id,
              processedAt: new Date()
            }
          }
        });
      }

      res.json({ received: true, processed: true });

    } catch (error) {
      console.error('💥 Webhook processing error:', error);
      res.status(500).json({ error: 'Internal server error' });
    }
  },

  // Check payment status
  checkPaymentStatus: async (req, res) => {
    try {
      const { token } = req.params;
      console.log("token:", token);
      
      const response = await axios.get(
        `${PAYMEE_CONFIG.baseURL}/api/v2/payments/${token}/check`,
        {
          headers: {
            'Authorization': `Token ${PAYMEE_CONFIG.apiKey}`,
            'Content-Type': 'application/json'
          }
        }
      );
      console.log("response data:", response.data);
      res.json(response.data);

    } catch (error) {
      console.error("Status check error:", error.response?.data || error.message);
      res.status(500).json({ 
        error: error.response?.data || error.message 
      });
    }
  },
  configCheck :async (req, res) => {
  res.json({
    paymee: {
      apiKey: "process.env.PAYMEE_API_KEY" ? "✅ SET" : "❌ MISSING",
      merchant: "process.env.PAYMEE_MERCHANT" ? "✅ SET" : "❌ MISSING",
      baseUrl: "process.env.PAYMEE_BASE_URL" || "❌ MISSING",
      webhookUrl: "process.env.PAYMEE_WEBHOOK_URL" ? "✅ SET" : "❌ MISSING"
    },
  });
}
};
  // Helper function to process successful payments (for polling)
  async function processSuccessfulPayment(order_id, user_id) {
  try {
    const user = await User.findOne({ 'pendingPayments.reference': order_id });
    if (!user) return;
    
    const pendingPayment = user.pendingPayments.find(p => p.reference === order_id);
    
    if (pendingPayment) {
      // Process single item
      if (pendingPayment.item) {
        await Item.findByIdAndUpdate(pendingPayment.item, { 
          status: "4",
          soldAt: new Date(),
          soldTo: user_id
        });
      }
      
      // Process cart items
      if (pendingPayment.items) {
        for (const item of pendingPayment.items) {
          await Item.findByIdAndUpdate(item.itemId, { 
            status: "4",
            soldAt: new Date(),
            soldTo: user_id
          });
        }
      }

      // Update user records
      await User.findByIdAndUpdate(user_id, {
        $pull: { pendingPayments: { reference: order_id } },
        $push: {
          purchaseHistory: {
            items: pendingPayment.items || [{ itemId: pendingPayment.item, quantity: pendingPayment.quantity }],
            purchasedAt: new Date(),
            amount: pendingPayment.amount,
            status: 'completed',
            reference: order_id,
            processedVia: 'polling'
          }
        }
      });
    }
  } catch (error) {
    console.error("Error processing payment:", error);
  }
}