const paymeeController = require("../controllers/paymee.controller");
const express = require("express");
const router = express.Router();
const axios = require("axios");
require("dotenv").config();
module.exports = (app) => {
  app.post("/api/paymee/create-payment", paymeeController.createPayment);
  app.post(
    "/api/paymee/create-cart-payment",
    paymeeController.createCartPayment
  );
  app.get(
    "/api/paymee/check-status/:token",
    paymeeController.checkPaymentStatus
  );
  router.post(
    "/api/paymee/webhook",
    express.raw({ type: "application/json" }),
    paymeeController.handleWebhook
  );
  router.get("/api/paymee/configscheck", async (req, res) => {
    try {
      res.json({
        paymee: {
          apiKey: process.env.PAYMEE_API_KEY ? "✅ SET" : "❌ MISSING",
          merchant: process.env.PAYMEE_MERCHANT ? "✅ SET" : "❌ MISSING",
          baseUrl: process.env.PAYMEE_BASE_URL || "❌ MISSING",
          webhookUrl: process.env.PAYMEE_WEBHOOK_URL ? "✅ SET" : "❌ MISSING",
        },
      });
    } catch (error) {
      res.status(500).json({
        error: "Config check failed",
        message: error.message,
      });
    }
  });
  app.get("/api/paymee/test-auth", async (req, res) => {
    try {
      const response = await axios.get(
        "https://sandbox.paymee.tn/api/v2/payments/check",
        {
          headers: {
            Authorization: `Token b26e5c2782d0510b841b9868c5585a5cc91a011e`,
            "Content-Type": "application/json",
          },
        }
      );
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
      res.send(response.data);
    } catch (error) {
      res.status(500).json({
        success: false,
        message: "Paymee connection failed",
        error: error.response?.data || error.message,
        status: error.response?.status,
      });
    }
  });
};
