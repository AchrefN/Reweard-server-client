const User = require("../models/user");
const Item = require("../models/item");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
require("dotenv").config();
const nodemailer = require("nodemailer");
const crypto = require("crypto");
const axios = require("axios");

function buildRedirectUrl(action, params = {}) {
  const base = process.env.FRONTEND_URL; // e.g., https://yourproject.vercel.app
  const query = new URLSearchParams({ action, ...params }).toString();
  return `${base}/open-app?${query}`;
}

const onlineConfig = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
};
const transporter = nodemailer.createTransport({
  service: "gmail", // or your email service
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

// FREE Email Validation API Options

// Option 1: AbstractAPI (100 free validations/month)
const validateEmailWithAbstractAPI = async (email) => {
  try {
    const response = await axios.get(
      `https://emailvalidation.abstractapi.com/v1/`,
      {
        params: {
          api_key: process.env.ABSTRACT_API_KEY,
          email: email,
        },
        timeout: 5000,
      }
    );

    const data = response.data;
    return {
      valid:
        data.is_valid_format.value && data.deliverability === "DELIVERABLE",
      reason: data.deliverability,
      suggestion: null,
      disposable: data.is_disposable_email.value,
      freeProvider: data.is_free_email.value,
    };
  } catch (error) {
    console.log("AbstractAPI validation error:", error.message);
    return { valid: true, reason: "API_ERROR" }; // Fail gracefully
  }
};

// Option 2: Rapid Email Verifier (100% Free & Open Source)
const validateEmailWithRapidVerifier = async (email) => {
  try {
    const response = await axios.get(
      `https://rapid-email-verifier.fly.dev/api/verify`,
      {
        params: { email: email },
        timeout: 5000,
      }
    );

    const data = response.data;
    return {
      valid: data.valid,
      reason: data.reason || "UNKNOWN",
      suggestion: data.suggestion || null,
      disposable: data.disposable || false,
      freeProvider: data.free_email || false,
    };
  } catch (error) {
    console.log("Rapid Email Verifier error:", error.message);
    return { valid: true, reason: "API_ERROR" }; // Fail gracefully
  }
};

// Option 3: Maileroo (500 free validations/month)

// Option 4: ZeroBounce (100 free validations/month with business domain signup)
const validateEmailWithZeroBounce = async (email) => {
  try {
    const response = await axios.get(`https://api.zerobounce.net/v2/validate`, {
      params: {
        api_key: process.env.ZEROBOUNCE_API_KEY,
        email: email,
      },
      timeout: 5000,
    });

    const data = response.data;
    return {
      valid: data.status === "valid",
      reason: data.status.toUpperCase(),
      suggestion: data.did_you_mean || null,
      disposable: data.disposable_email || false,
      freeProvider: data.free_email || false,
    };
  } catch (error) {
    console.log("ZeroBounce validation error:", error.message);
    return { valid: true, reason: "API_ERROR" }; // Fail gracefully
  }
};

// Main validation function that tries multiple APIs
const validateEmailWithAPI = async (email) => {
  // Try APIs in order of preference
  const apis = [
    { name: "RapidVerifier", func: validateEmailWithRapidVerifier }, // Free & no limits
    { name: "AbstractAPI", func: validateEmailWithAbstractAPI },
    { name: "ZeroBounce", func: validateEmailWithZeroBounce },
  ];

  for (const api of apis) {
    try {
      const result = await api.func(email);
      if (result.reason !== "API_ERROR") {
        console.log(`Email validated using ${api.name}:`, result);
        return result;
      }
    } catch (error) {
      console.log(`${api.name} failed, trying next API...`);
      continue;
    }
  }

  // If all APIs fail, return a basic validation result
  console.log("All APIs failed, using basic validation");
  return { valid: true, reason: "BASIC_CHECK", suggestion: null };
};

// Basic email format validation
const validateEmailFormat = (email) => {
  const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
  return emailRegex.test(email);
};
module.exports = {
  updatePassword: async (req, res) => {
    try {
      console.log("inside update password");
      const { userToken } = req.cookies;
      if (!userToken) {
        console.log("no token found");
        return res.status(400).json({ message: "Token not found." });
      }
      console.log("past token check");
      const decodedToken = jwt.verify(userToken, process.env.jwt);
      const userId = decodedToken.id;
      console.log("decoded token id:", userId);
      const { currentPassword, newPassword, confirmNewPassword } = req.body;
      if (!currentPassword || !newPassword || !confirmNewPassword) {
        return res
          .status(400)
          .json({ message: "All password fields are required." });
      }
      console.log("past body check");
      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found." });
      }
      console.log("found user:", user.email);
      // Verify the current password
      const isMatch = await bcrypt.compare(currentPassword, user.password);
      console.log("is current password match?:", isMatch);
      if (!isMatch) {
        console.log("Current password does not match");
        return res
          .status(400)
          .json({
            currentPassword: { message: "Incorrect current password." },
          });
      }

      // Check if new passwords match
      if (newPassword !== confirmNewPassword) {
        console.log("New passwords do not match");
        return res
          .status(400)
          .json({
            confirmNewPassword: { message: "New passwords don't match." },
          });
      }

      // Update the password
      user.password = newPassword;
      user.confirmPW = confirmNewPassword; // Assuming you have this virtual field
      console.log("Updating password for user:", user.email);
      await user.save();

      res.status(200).json({ message: "Password updated successfully." });
    } catch (error) {
      if (error.name === "JsonWebTokenError") {
        return res.status(401).json({ message: "Invalid or expired token." });
      }
      console.error("Password update error:", error);
      res.status(500).json({ message: "Error updating password." });
    }
  },
  forgotPassword: async (req, res) => {
    try {
      const { email } = req.body;

      // Check if email exists
      const user = await User.findOne({ email });
      if (!user) {
        return res.status(404).json({ message: "Email not found" });
      }

      // Generate reset token
      const resetToken = crypto.randomBytes(32).toString("hex");
      const resetTokenExpiry = Date.now() + 3600000; // 1 hour from now

      // Save token to user
      user.resetPasswordToken = resetToken;
      user.resetPasswordExpires = resetTokenExpiry;
      // await user.save();
      await User.updateOne(
        { _id: user._id },
        {
          resetPasswordToken: resetToken,
          resetPasswordExpires: resetTokenExpiry,
        }
      );

      // Create reset URL
      // const resetUrl = `${process.env.FRONTEND_URL}/reset-password/${resetToken}`;
      // const appResetUrl = `reweard://reset-password?token=${resetToken}`;

      // Create mobile app deep link URL

      // const resetUrl = `${process.env.FRONTEND_URL}/reset-password/${resetToken}`;
      // const appResetUrl = buildRedirectUrl("reset-password", { token: resetToken });

      const resetUrl = `${process.env.FRONTEND_URL}/reset-password/${resetToken}`;
      const appResetUrl = buildRedirectUrl("reset-password", {
        token: resetToken,
      });

      // Send email
      const mailOptions = {
        to: user.email,
        from: process.env.EMAIL_FROM,
        subject: "Password Reset Request",
        html: ` 
      <h1>Password Reset</h1> 
        <p>Hello ${user.fName},</p>
        <p>A password reset was requested for your account. Please click one of the links below to reset your password:</p>
        
        <!-- Mobile App Universal Link -->
        <p>If you are on a mobile device and have the app installed, please use this link:</p>
        <a href="${appResetUrl}" style="padding: 10px 20px; background-color: #007bff; color: white; text-decoration: none; border-radius: 5px;">Reset in App</a>
        <br/><br/>
        
        <!-- Web Browser Fallback Link -->
        <p>If you are using a web browser, use this link:</p>
        <a href="${resetUrl}" style="padding: 10px 20px; background-color: #28a745; color: white; text-decoration: none; border-radius: 5px;">Reset in Browser</a>
        <br/><br/>
        
        <p>This link will expire in 1 hour.</p>
        <p>If you did not request a password reset, please ignore this email.</p>
      `,
      };

      await transporter.sendMail(mailOptions);

      res.status(200).json({ message: "Password reset email sent" });
    } catch (error) {
      console.error("Forgot password error:", error);
      res.status(500).json({ message: "Error sending password reset email" });
    }
  },

  validateResetToken: async (req, res) => {
    try {
      const { token } = req.params;

      // Find user with valid token
      const user = await User.findOne({
        resetPasswordToken: token,
        resetPasswordExpires: { $gt: Date.now() },
      });

      if (!user) {
        return res.status(400).json({
          valid: false,
          message: "Password reset token is invalid or has expired",
        });
      }

      res.status(200).json({
        valid: true,
        message: "Token is valid",
      });
    } catch (error) {
      console.error("Token validation error:", error);
      res.status(500).json({
        valid: false,
        message: "Error validating token",
      });
    }
  },

  resetPassword: async (req, res) => {
    try {
      const { token } = req.params;
      const { password, confirmPW } = req.body;

      // Find user with valid token
      const user = await User.findOne({
        resetPasswordToken: token,
        resetPasswordExpires: { $gt: Date.now() },
      });

      if (!user) {
        return res
          .status(400)
          .json({ message: "Password reset token is invalid or has expired" });
      }

      // Validate passwords match
      if (password !== confirmPW) {
        return res
          .status(400)
          .json({ confirmPW: { message: "Passwords don't match" } });
      }

      // Check if the new password is the same as the current password
      const isSamePassword = await bcrypt.compare(password, user.password);

      if (isSamePassword) {
        // Password is the same, use updateOne to bypass middleware
        await User.updateOne(
          { _id: user._id },
          {
            $unset: {
              resetPasswordToken: "",
              resetPasswordExpires: "",
            },
          }
        );

        res.status(200).json({
          message:
            "You entered your current password. Reset token cleared, password unchanged.",
        });
      } else {
        // Password is different, update it normally
        user.password = password;
        user.confirmPW = confirmPW;
        user.resetPasswordToken = undefined;
        user.resetPasswordExpires = undefined;
        await user.save();

        // await User.updateOne(
        //   { _id: user._id },
        //   {
        //     password: password,
        //     confirmPW: confirmPW,
        //     resetPasswordToken: undefined,
        //     resetPasswordExpires: undefined,
        //   }
        // );
        // Send confirmation email only for actual password changes
        const mailOptions = {
          to: user.email,
          from: process.env.EMAIL_FROM,
          subject: "Password Reset Confirmation",
          html: `<p>Your password has been successfully reset</p>`,
        };

        await transporter.sendMail(mailOptions);

        res
          .status(200)
          .json({ message: "Password has been reset successfully" });
      }
    } catch (error) {
      console.error("Reset password error:", error);
      res.status(500).json({ message: "Error resetting password" });
    }
  },
  // register: async (req, res) => {
  //   try {
  //     const userFromDb = await User.findOne({ email: req.body.email });
  //     if (userFromDb) {
  //       return res
  //         .status(400)
  //         .json({ email: { message: "Email Already Exist. Try to Login." } });
  //     }
  //     console.log("this is reg ==>", req.body);
  //     const user = await User.create({...req.body, profilePic: { url: `${process.env.PUBLIC_URL}/image/default-profile-pic.png` } });
  //     const userToken = jwt.sign({ id: user._id }, process.env.jwt);

  //     res
  //       .status(201)
  //       .cookie("userToken", userToken, onlineConfig)
  //       .json({ token: userToken });
  //     // res.status(201).json(user);
  //   } catch (error) {
  //     res.status(400).json(error.errors);
  //   }
  // },

  //   login0: async (req, res) => {
  //     const userFromDb = await User.findOne({ email: req.body.email });
  //     if (!userFromDb) {
  //       return res
  //         .status(400)
  // //         .json({password:{message:""}, email: { message: "Email doesn't exist" } });
  //         .json({ email: { message: "Email doesn't exist" } });
  //     } else {
  //       try {
  //         const compareResult = await bcrypt.compare(
  //           req.body.password,
  //           userFromDb.password
  //         );
  //         if (!compareResult) {
  //           return res
  //             .status(400)
  //             // .json({ email:{message:""}, password: { message: "Wrong password" } });
  //             .json({ password: { message: "Wrong password" } });
  //         } else {
  //           const userToken = jwt.sign(
  //             { id: userFromDb._id, isAdmin: userFromDb.isAdmin },
  //             process.env.jwt
  //           );
  //           return res
  //             .status(200)
  //             .cookie("userToken", userToken, onlineConfig)
  //             .json({ token: userToken });
  //         }
  //       } catch (error) {
  //         res.status(400).json(error);
  //       }
  //     }
  //   },
  register: async (req, res) => {
    try {
      const { email } = req.body;

      // Step 1: Check if email already exists
      const existingUser = await User.findOne({ email });
      if (existingUser) {
        if (existingUser.emailVerified) {
          return res.status(400).json({
            email: { message: "Email already exists. Try to login." },
          });
        }
        // else {
        //   // User exists but email not verified, allow re-registration
        //   await User.deleteOne({ _id: existingUser._id });
        // }
      }

      // Step 2: Validate email format
      if (!validateEmailFormat(email)) {
        return res.status(400).json({
          email: { message: "Please enter a valid email format." },
        });
      }

      // Step 3: API-based email validation
      console.log(`Validating email: ${email}`);
      const validationResult = await validateEmailWithAPI(email);

      // Check if email is valid
      if (!validationResult.valid) {
        let message = "Email address appears to be invalid or undeliverable.";

        if (validationResult.suggestion) {
          message = `Did you mean ${validationResult.suggestion}?`;
        } else if (validationResult.reason === "INVALID_DOMAIN") {
          message = "Email domain does not exist.";
        } else if (validationResult.reason === "INVALID_FORMAT") {
          message = "Email format is invalid.";
        }

        return res.status(400).json({
          email: { message },
        });
      }

      // Check for disposable email
      if (validationResult.disposable) {
        return res.status(400).json({
          email: {
            message:
              "Temporary/disposable email addresses are not allowed. Please use a permanent email address.",
          },
        });
      }

      // Optional: Warn about free email providers (but don't block)
      if (validationResult.freeProvider) {
        console.log(`User registering with free email provider: ${email}`);
        // You can add logic here to flag these accounts or require additional verification
      }

      // Step 4: Generate email verification token
      const emailVerificationToken = crypto.randomBytes(32).toString("hex");
      const emailVerificationExpiry = Date.now() + 3600000; // 1 hour

      // Step 5: Create user with pending email verification
      console.log("Creating user with verified email:", req.body);
      const user = await User.create({
        ...req.body,
        profilePic: {
          url: `${process.env.PUBLIC_URL}/image/1758314961474-117f0a7d2b5c41239ad2456baf5c3eac_t.jpeg`,
        },
        emailVerified: false,
        emailVerificationToken,
        emailVerificationExpiry,
        emailValidationResult: validationResult.reason, // Store validation result
      });

      // Step 6: Send verification email
      // const verificationUrl = `${process.env.FRONTEND_URL}/verify-email/${emailVerificationToken}`;
      // const appVerificationUrl = `reweard://verify-email?token=${emailVerificationToken}`;

      const verificationUrl = `${process.env.FRONTEND_URL}/verify-email/${emailVerificationToken}`;
      const appVerificationUrl = buildRedirectUrl("verify-email", {
        token: emailVerificationToken,
      });

      const mailOptions = {
        to: user.email,
        from: process.env.EMAIL_FROM,
        subject: "Verify Your Email Address - Welcome to Reweard!",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <div style="background-color: #f8f9fa; padding: 20px; text-align: center;">
              <h1 style="color: #007bff; margin: 0;">Welcome to Reweard!</h1>
            </div>
            
            <div style="padding: 30px;">
              <h2>Hello ${user.fName || "there"}!</h2>
              <p>Thank you for registering with Reweard! We've verified that your email address is valid and deliverable.</p>
              <p>To complete your registration and start using your account, please verify your email address by clicking one of the buttons below:</p>
              
              <div style="text-align: center; margin: 30px 0;">
                <!-- Mobile App Link -->
                <p style="margin-bottom: 15px;"><strong>If you're using our mobile app:</strong></p>
                <a href="${appVerificationUrl}" style="display: inline-block; padding: 12px 25px; background-color: #007bff; color: white; text-decoration: none; border-radius: 6px; font-weight: bold; margin-bottom: 20px;">Verify in Mobile App</a>
                
                <br/>
                
                <!-- Web Browser Link -->
                <p style="margin-bottom: 15px;"><strong>If you're using a web browser:</strong></p>
                <a href="${verificationUrl}" style="display: inline-block; padding: 12px 25px; background-color: #28a745; color: white; text-decoration: none; border-radius: 6px; font-weight: bold;">Verify in Browser</a>
              </div>
              
              <div style="background-color: #fff3cd; border: 1px solid #ffeaa7; padding: 15px; border-radius: 6px; margin: 20px 0;">
                <p style="margin: 0; color: #856404;"><strong>⚠️ Important:</strong> This verification link will expire in 1 hour for security reasons.</p>
              </div>
              
              <p style="color: #6c757d; font-size: 14px;">If you didn't create an account with Reweard, please ignore this email. Your email address will not be added to our system.</p>
              
              <hr style="border: none; border-top: 1px solid #dee2e6; margin: 30px 0;">
              
              <p style="color: #6c757d; font-size: 12px; text-align: center;">
                If the buttons above don't work, you can copy and paste this link into your browser:<br/>
                <span style="word-break: break-all;">${verificationUrl}</span>
              </p>
            </div>
          </div>
        `,
      };

      await transporter.sendMail(mailOptions);

      // Step 7: Return success response
      res.status(201).json({
        message:
          "Registration successful! Your email has been validated. Please check your email to verify your account.",
        emailSent: true,
        emailAddress: email,
        emailValidation: {
          provider: validationResult.reason,
          freeEmail: validationResult.freeProvider || false,
        },
        userId: user._id,
      });
    } catch (error) {
      console.error("Registration error:", error);

      // Handle validation errors from Mongoose
      if (error.name === "ValidationError") {
        const validationErrors = {};
        Object.keys(error.errors).forEach((key) => {
          validationErrors[key] = { message: error.errors[key].message };
        });
        return res.status(400).json(validationErrors);
      }

      res.status(500).json({
        message: "Registration failed. Please try again.",
      });
    }
  },

  // Email verification endpoint
  verifyEmail: async (req, res) => {
    try {
      const { token } = req.params;
      console.log("inside verify email");
      // Find user with valid verification token
      const user = await User.findOne({
        emailVerificationToken: token,
        emailVerificationExpiry: { $gt: Date.now() },
      });

      if (!user) {
        console.log("no user found");
        return res.status(400).json({
          valid: false,
          message:
            "Email verification link is invalid or has expired. Please register again or request a new verification email.",
        });
      }

      // Mark email as verified and clear verification fields
      user.emailVerified = true;
      user.emailVerificationToken = undefined;
      user.emailVerificationExpiry = undefined;
      await user.save();

      // Create JWT token after successful verification
      const userToken = jwt.sign(
        { id: user._id, isAdmin: user.isAdmin || false },
        process.env.jwt
      );

      res.status(200).cookie("userToken", userToken, onlineConfig).json({
        valid: true,
        message: "Email verified successfully! Welcome to Reweard!",
        token: userToken,
      });
    } catch (error) {
      console.error("Email verification error:", error);
      res.status(500).json({
        valid: false,
        message: "Error verifying email. Please try again or contact support.",
      });
    }
  },

  // Resend verification email
  resendVerificationEmail: async (req, res) => {
    try {
      const { email } = req.body;
      console.log("Resend verification requested for:", email);
      if (!email) {
        return res.status(400).json({
          message: "Email address is required.",
        });
      }
      console.log("email exists");
      const user = await User.findOne({ email });
      if (!user) {
        console.log("user doesnt exist or already verified or missing field");
        return res.status(404).json({
          message: "User not found or email already verified.",
        });
      }
      if (user.emailVerified) {
        return res.status(400).json({
          message: "Email already verified.",
        });
      }
      // Generate new verification token
      const emailVerificationToken = crypto.randomBytes(32).toString("hex");
      const emailVerificationExpiry = Date.now() + 3600000; // 1 hour

      // user.emailVerificationToken = emailVerificationToken;
      // user.emailVerificationExpiry = emailVerificationExpiry;
      await User.updateOne(
        { _id: user._id },
        {
          emailVerificationToken: emailVerificationToken,
          emailVerificationExpiry: emailVerificationExpiry,
        }
      );

      // Send new verification email
      // const verificationUrl = `${process.env.FRONTEND_URL}/verify-email/${emailVerificationToken}`;
      // const appVerificationUrl = `reweard://verify-email?token=${emailVerificationToken}`;
      const verificationUrl = `${process.env.FRONTEND_URL}/verify-email/${emailVerificationToken}`;
      const appVerificationUrl = buildRedirectUrl("verify-email", {
        token: emailVerificationToken,
      });

      const mailOptions = {
        to: user.email,
        from: process.env.EMAIL_FROM,
        subject: "Email Verification - New Link Requested",
        html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <div style="background-color: #f8f9fa; padding: 20px; text-align: center;">
              <h1 style="color: #007bff; margin: 0;">Email Verification</h1>
            </div>
            
            <div style="padding: 30px;">
              <h2>Hello ${user.fName || "there"}!</h2>
              <p>You requested a new email verification link. Please click one of the buttons below to verify your email address:</p>
              
              <div style="text-align: center; margin: 30px 0;">
                <p style="margin-bottom: 15px;"><strong>Mobile App:</strong></p>
                <a href="${appVerificationUrl}" style="display: inline-block; padding: 12px 25px; background-color: #007bff; color: white; text-decoration: none; border-radius: 6px; font-weight: bold; margin-bottom: 20px;">Verify in App</a>
                
                <br/>
                
                <p style="margin-bottom: 15px;"><strong>Web Browser:</strong></p>
                <a href="${verificationUrl}" style="display: inline-block; padding: 12px 25px; background-color: #28a745; color: white; text-decoration: none; border-radius: 6px; font-weight: bold;">Verify in Browser</a>
              </div>
              
              <div style="background-color: #fff3cd; border: 1px solid #ffeaa7; padding: 15px; border-radius: 6px; margin: 20px 0;">
                <p style="margin: 0; color: #856404;"><strong>⚠️ Important:</strong> This new verification link will expire in 1 hour.</p>
              </div>
            </div>
          </div>
        `,
      };

      await transporter.sendMail(mailOptions);

      res.status(200).json({
        message:
          "New verification email sent successfully! Please check your inbox.",
        emailSent: true,
      });
    } catch (error) {
      console.error("Resend verification error:", error);
      res.status(500).json({
        message: "Error sending verification email. Please try again.",
      });
    }
  },
  login: async (req, res) => {
    const userFromDb = await User.findOne({ email: req.body.email });
    if (!userFromDb) {
      return res.status(400).json({
        email: { message: "Email doesn't exist" },
      });
    }

    try {
      const compareResult = await bcrypt.compare(
        req.body.password,
        userFromDb.password
      );

      if (!compareResult) {
        return res.status(400).json({
          password: { message: "Wrong password" },
        });
      }

      // Check if email is verified
      if (!userFromDb.emailVerified) {
        return res.status(403).json({
          message:
            "Please verify your email address before logging in. Check your inbox or request a new verification email.",
          emailVerified: false,
          email: userFromDb.email,
        });
      }

      // Clear any pending reset tokens
      if (userFromDb.resetPasswordToken || userFromDb.resetPasswordExpires) {
        userFromDb.resetPasswordToken = undefined;
        userFromDb.resetPasswordExpires = undefined;
        // await userFromDb.save();

        await User.updateOne(
          { _id: userFromDb._id },
          { resetPasswordToken: undefined, resetPasswordExpires: undefined }
        );
      }

      const userToken = jwt.sign(
        { id: userFromDb._id, isAdmin: userFromDb.isAdmin },
        process.env.jwt
      );

      return res.status(200).cookie("userToken", userToken, onlineConfig).json({
        token: userToken,
        message: "Login successful!",
      });
    } catch (error) {
      console.error("Login error:", error);
      res.status(500).json({
        message: "Login failed. Please try again.",
      });
    }
  },
  //   login1: async (req, res) => {
  //   const userFromDb = await User.findOne({ email: req.body.email });
  //   if (!userFromDb) {
  //     return res
  //       .status(400)
  //       .json({ email: { message: "Email doesn't exist" } });
  //   } else {
  //     try {
  //       const compareResult = await bcrypt.compare(
  //         req.body.password,
  //         userFromDb.password
  //       );
  //       console.log("this is compare result", compareResult);
  //       if (compareResult) {
  //         // If password is correct, clear any pending reset tokens automatically
  //         if (userFromDb.resetPasswordToken || userFromDb.resetPasswordExpires) {
  //           userFromDb.resetPasswordToken = undefined;
  //           userFromDb.resetPasswordExpires = undefined;
  //           await userFromDb.save();
  //         }

  //         const userToken = jwt.sign(
  //           { id: userFromDb._id, isAdmin: userFromDb.isAdmin },
  //           process.env.jwt
  //         );
  //         return res
  //           .status(200)
  //           .cookie("userToken", userToken, onlineConfig)
  //           .json({ token: userToken });
  //       } else {
  //         return res
  //           .status(400)
  //           .json({ password: { message: "Wrong password" } });
  //       }
  //     } catch (error) {
  //       res.status(400).json(error);
  //     }
  //   }
  // },
  logout: async (req, res) => {
    // const { userToken } = req.cookies;

    try {
      res.clearCookie("userToken", onlineConfig);
      res.status(200).json({ message: "User Logged out successfully." });
    } catch (error) {
      res.status(400).json(error);
    }
  },
  getLoggedUser: async (req, res) => {
    const { userToken } = req.cookies;

    if (!userToken) {
      return res.status(400).json({ message: "Token not found." });
    }

    try {
      const token = jwt.verify(userToken, process.env.jwt);
      // console.log('TOKEN : ', token);
      const loggedUser = await User.findById(token.id).select(
        "-password -createdAt -itemsHistory"
      );
      // .populate("itemsHistory")
      // .populate({
      //                                 path:"itemsHistory",
      //                                 // match: { status: 1 }
      //                             }
      //                                 )
      // console.log("logged user from /logged route ===>", loggedUser);
      return res.status(200).json(loggedUser);
    } catch (error) {
      res.status(400).json(error);
    }
  },
  // getLoggedUserWithNotes : async (req,res) => {
  //     const {userToken} = req.cookies
  //     if(!userToken){
  //         return res.status(400).json({message:'Token not found.'})
  //     }
  //     try {
  //         const token = jwt.verify(userToken, process.env.jwt)
  //         console.log('TOKEN : ', token);
  //         const loggedUser  =  await User.findById(token.id).select('-password -createdAt').populate('notes')
  //         return res.status(200).json(loggedUser)
  //     } catch (error) {
  //         res.status(400).json(error)
  //     }
  // }

  findAllUsers: async (req, res) => {
    const { userToken } = req.cookies;
    if (!userToken) {
      return res.status(400).json({ message: "Token not found." });
    }
    // User.find()
    //   .then((docs) => {
    //     res.json(docs);
    //   })
    //   .catch((err) => res.json(err));
  },

  findOneUserById: (req, res) => {
    const { userToken } = req.cookies;
    if (!userToken) {
      return res.status(400).json({ message: "Token not found." });
    }
    const decodedToken = jwt.verify(userToken, process.env.jwt);
    const loggedId = decodedToken.id;
    const targetId = req.params.id;
    // const populateOptions = {
    //   path: "itemsHistory",
    //   ...(userId !== loggedId && { match: { status: "1" } }),
    // };

    const isOwner = loggedId === targetId;

    const populateOptions = {
      path: "itemsHistory",
      match: {
        $and: [
          { status: { $nin: ["3", "5"] } }, // Exclude status 3 and 5
          ...(isOwner ? [] : [{ status: "1" }]), // If not owner, only show status: 1
        ],
      },
    };

    User.findOne({ _id: targetId })
      .select("-password -createdAt ")
      .populate(populateOptions)
      .then(async (response) => {
        // console.log("beginning of findone , response ===>", response);
        const oneUser = response.toObject();
        // console.log("oneUser after objectifying ===>", oneUser);
        // console.log("before isowner", isOwner);
        if (!isOwner) {
          console.log("inside owner condition");
          if (!oneUser.showEmail) delete oneUser.email;
          if (!oneUser.showPhone) delete oneUser.phone;
          // if (!oneUser.showAdress) delete oneUser.adress;
        }
        // const userWithData =  await {
        //     ...oneUser,
        //     ...(showEmail  && { email: oneUser.email}),
        //     ...(showPhone && { phone: oneUser.phone}),
        //     ...(showAddress && { address: oneUser.address})
        // }

        // console.log("oneUser data==>", oneUser);
        // console.log("oneUser ===>", oneUser);
        res.json(oneUser);
      })
      .catch((err) => res.json(err));
  },

  editUser: async (req, res) => {
    const { userToken } = req.cookies;
    console.log("inside edit user");
    if (!userToken) {
      console.log("no token");
      return res.status(400).json({ message: "Token not found." });
    }
    try {
      const decodedToken = jwt.verify(userToken, process.env.jwt);
      const loggedId = decodedToken.id;
      const targetId = req.params.id;

      const isOwner = loggedId === targetId;

      if (!isOwner) {
        return res
          .status(403)
          .json({ message: "You are not authorized to edit this user." });
      }

      console.log("THIS IS REQ FILE update =====>", req.files);
      console.log("THIS IS REQ BODY update =====>", req.body);

      // Get current user data
      const currentUser = await User.findById(loggedId);
      if (!currentUser) {
        return res.status(404).json({ message: "User not found." });
      }

      const newEmail = req.body.email;
      const isEmailChanging = newEmail && newEmail !== currentUser.email;

      // If email is changing, perform validation and verification process
      if (isEmailChanging) {
        console.log(
          `Email change requested: ${currentUser.email} -> ${newEmail}`
        );

        // Check if new email already exists (and belongs to another user)
        const existingUser = await User.findOne({ email: newEmail });
        if (existingUser && existingUser._id.toString() !== loggedId) {
          return res.status(400).json({
            email: {
              message: "Email already exists. Please choose a different email.",
            },
          });
        }

        // Validate email format
        if (!validateEmailFormat(newEmail)) {
          return res.status(400).json({
            email: { message: "Please enter a valid email format." },
          });
        }

        // API-based email validation
        console.log(`Validating new email: ${newEmail}`);
        const validationResult = await validateEmailWithAPI(newEmail);

        // Check if email is valid
        if (!validationResult.valid) {
          let message = "Email address appears to be invalid or undeliverable.";

          if (validationResult.suggestion) {
            message = `Did you mean ${validationResult.suggestion}?`;
          } else if (validationResult.reason === "INVALID_DOMAIN") {
            message = "Email domain does not exist.";
          } else if (validationResult.reason === "INVALID_FORMAT") {
            message = "Email format is invalid.";
          }

          return res.status(400).json({
            email: { message },
          });
        }

        // Check for disposable email
        if (validationResult.disposable) {
          return res.status(400).json({
            email: {
              message:
                "Temporary/disposable email addresses are not allowed. Please use a permanent email address.",
            },
          });
        }

        // Generate new email verification token
        const emailVerificationToken = crypto.randomBytes(32).toString("hex");
        const emailVerificationExpiry = Date.now() + 3600000; // 1 hour

        // Store the pending email change in user document
        req.body.pendingEmail = newEmail;
        req.body.emailVerificationToken = emailVerificationToken;
        req.body.emailVerificationExpiry = emailVerificationExpiry;
        req.body.emailValidationResult = validationResult.reason;

        // Don't change the actual email yet - keep the current one
        delete req.body.email;

        // Send verification email to the NEW email address
        // const verificationUrl = `${process.env.FRONTEND_URL}/verify-email-change/${emailVerificationToken}`;
        // const appVerificationUrl = `reweard://verify-email-change?token=${emailVerificationToken}`;

        const verificationUrl = `${process.env.FRONTEND_URL}/verify-email/${emailVerificationToken}`;
        const appVerificationUrl = buildRedirectUrl("verify-email", {
          token: emailVerificationToken,
        });

        const mailOptions = {
          to: newEmail, // Send to NEW email
          from: process.env.EMAIL_FROM,
          subject: "Verify Your New Email Address - Reweard",
          html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <div style="background-color: #f8f9fa; padding: 20px; text-align: center;">
              <h1 style="color: #007bff; margin: 0;">Email Change Verification</h1>
            </div>
            
            <div style="padding: 30px;">
              <h2>Hello ${currentUser.fName || "there"}!</h2>
              <p>You requested to change your email address from <strong>${
                currentUser.email
              }</strong> to <strong>${newEmail}</strong>.</p>
              <p>To confirm this change, please verify your new email address by clicking one of the buttons below:</p>
              
              <div style="text-align: center; margin: 30px 0;">
                <p style="margin-bottom: 15px;"><strong>Mobile App:</strong></p>
                <a href="${appVerificationUrl}" style="display: inline-block; padding: 12px 25px; background-color: #007bff; color: white; text-decoration: none; border-radius: 6px; font-weight: bold; margin-bottom: 20px;">Verify in App</a>
                
                <br/>
                
                <p style="margin-bottom: 15px;"><strong>Web Browser:</strong></p>
                <a href="${verificationUrl}" style="display: inline-block; padding: 12px 25px; background-color: #28a745; color: white; text-decoration: none; border-radius: 6px; font-weight: bold;">Verify in Browser</a>
              </div>
              
              <div style="background-color: #fff3cd; border: 1px solid #ffeaa7; padding: 15px; border-radius: 6px; margin: 20px 0;">
                <p style="margin: 0; color: #856404;"><strong>⚠️ Important:</strong> This verification link will expire in 1 hour. Until you verify this new email, your current email (${
                  currentUser.email
                }) will remain active.</p>
              </div>
              
              <p style="color: #6c757d; font-size: 14px;">If you didn't request this email change, please ignore this email and your account will remain unchanged.</p>
            </div>
          </div>
        `,
        };

        try {
          await transporter.sendMail(mailOptions);
          console.log(`Email change verification sent to: ${newEmail}`);
        } catch (emailError) {
          console.error("Error sending email change verification:", emailError);
          return res.status(500).json({
            message: "Failed to send verification email. Please try again.",
          });
        }
      }

      // Handle file uploads
      const files = req && req.files;
      const oldPic = req.body && req.body.profilePic && req.body.profilePic.url;

      let fileUri = "";
      if (files && files.length > 0) {
        fileUri = `${process.env.PUBLIC_URL}/image/${files[0].filename}`;
      }

      // Handle location
      let location = {};
      if (req.body && req.body.lat && req.body.lng) {
        location = {
          lat: parseFloat(req.body.lat),
          lng: parseFloat(req.body.lng),
        };
      }

      // Update user with new data
      const updatedUser = await User.findOneAndUpdate(
        { _id: req.params.id },
        {
          ...req.body,
          location: location,
          profilePic: files && files.length > 0 ? { url: fileUri } : undefined,
        },
        { new: true }
      );

      // Prepare response message
      let responseMessage = "Profile updated successfully.";
      if (isEmailChanging) {
        responseMessage += ` A verification email has been sent to ${newEmail}. Please verify your new email address to complete the change.`;
      }

      res.json({
        user: updatedUser,
        message: responseMessage,
        emailChangeRequested: isEmailChanging,
        pendingEmail: isEmailChanging ? newEmail : undefined,
      });

      console.log("updated user==>", updatedUser);
    } catch (error) {
      console.error("Error in editUser:", error);
      res.status(500).json({
        message: "Error updating profile. Please try again.",
      });
    }
  },

  //   editUser1: async (req, res) => {
  //   const { userToken } = req.cookies;
  //   if (!userToken) {
  //     return res.status(400).json({ message: "Token not found." });
  //   }

  //   try {
  //     const decodedToken = jwt.verify(userToken, process.env.jwt);
  //     const loggedId = decodedToken.id;
  //     const targetId = req.params.id;

  //     const isOwner = loggedId === targetId;

  //     if (!isOwner) {
  //       return res.status(403).json({ message: "You are not authorized to edit this user." });
  //     }

  //     console.log("THIS IS REQ FILE update =====>", req.files);
  //     console.log("THIS IS REQ BODY update =====>", req.body);

  //     // Get current user data
  //     const currentUser = await User.findById(loggedId);
  //     if (!currentUser) {
  //       return res.status(404).json({ message: "User not found." });
  //     }

  //     const newEmail = req.body.email;
  //     const isEmailChanging = newEmail && newEmail !== currentUser.email;

  //     // If email is changing, perform validation and verification process
  //     if (isEmailChanging) {
  //       console.log(`Email change requested: ${currentUser.email} -> ${newEmail}`);

  //       // Check if new email already exists (and belongs to another user)
  //       const existingUser = await User.findOne({ email: newEmail });
  //       if (existingUser && existingUser._id.toString() !== loggedId) {
  //         return res.status(400).json({
  //           email: { message: "Email already exists. Please choose a different email." }
  //         });
  //       }

  //       // Validate email format
  //       if (!validateEmailFormat(newEmail)) {
  //         return res.status(400).json({
  //           email: { message: "Please enter a valid email format." }
  //         });
  //       }

  //       // API-based email validation
  //       console.log(`Validating new email: ${newEmail}`);
  //       const validationResult = await validateEmailWithAPI(newEmail);

  //       // Check if email is valid
  //       if (!validationResult.valid) {
  //         let message = "Email address appears to be invalid or undeliverable.";

  //         if (validationResult.suggestion) {
  //           message = `Did you mean ${validationResult.suggestion}?`;
  //         } else if (validationResult.reason === 'INVALID_DOMAIN') {
  //           message = "Email domain does not exist.";
  //         } else if (validationResult.reason === 'INVALID_FORMAT') {
  //           message = "Email format is invalid.";
  //         }

  //         return res.status(400).json({
  //           email: { message }
  //         });
  //       }

  //       // Check for disposable email
  //       if (validationResult.disposable) {
  //         return res.status(400).json({
  //           email: { message: "Temporary/disposable email addresses are not allowed. Please use a permanent email address." }
  //         });
  //       }

  //       // Generate new email verification token
  //       const emailVerificationToken = crypto.randomBytes(32).toString('hex');
  //       const emailVerificationExpiry = Date.now() + 3600000; // 1 hour

  //       // Store the pending email change in user document
  //       req.body.pendingEmail = newEmail;
  //       req.body.emailVerificationToken = emailVerificationToken;
  //       req.body.emailVerificationExpiry = emailVerificationExpiry;
  //       req.body.emailValidationResult = validationResult.reason;

  //       // Don't change the actual email yet - keep the current one
  //       delete req.body.email;

  //       // Send verification email to the NEW email address
  //       const verificationUrl = `${process.env.FRONTEND_URL}/verify-email-change/${emailVerificationToken}`;
  //       const appVerificationUrl = `reweard://verify-email-change?token=${emailVerificationToken}`;

  //       const mailOptions = {
  //         to: newEmail, // Send to NEW email
  //         from: process.env.EMAIL_FROM,
  //         subject: 'Verify Your New Email Address - Reweard',
  //         html: `
  //           <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
  //             <div style="background-color: #f8f9fa; padding: 20px; text-align: center;">
  //               <h1 style="color: #007bff; margin: 0;">Email Change Verification</h1>
  //             </div>

  //             <div style="padding: 30px;">
  //               <h2>Hello ${currentUser.fName || 'there'}!</h2>
  //               <p>You requested to change your email address from <strong>${currentUser.email}</strong> to <strong>${newEmail}</strong>.</p>
  //               <p>To confirm this change, please verify your new email address by clicking one of the buttons below:</p>

  //               <div style="text-align: center; margin: 30px 0;">
  //                 <p style="margin-bottom: 15px;"><strong>Mobile App:</strong></p>
  //                 <a href="${appVerificationUrl}" style="display: inline-block; padding: 12px 25px; background-color: #007bff; color: white; text-decoration: none; border-radius: 6px; font-weight: bold; margin-bottom: 20px;">Verify in App</a>

  //                 <br/>

  //                 <p style="margin-bottom: 15px;"><strong>Web Browser:</strong></p>
  //                 <a href="${verificationUrl}" style="display: inline-block; padding: 12px 25px; background-color: #28a745; color: white; text-decoration: none; border-radius: 6px; font-weight: bold;">Verify in Browser</a>
  //               </div>

  //               <div style="background-color: #fff3cd; border: 1px solid #ffeaa7; padding: 15px; border-radius: 6px; margin: 20px 0;">
  //                 <p style="margin: 0; color: #856404;"><strong>⚠️ Important:</strong> This verification link will expire in 1 hour. Until you verify this new email, your current email (${currentUser.email}) will remain active.</p>
  //               </div>

  //               <p style="color: #6c757d; font-size: 14px;">If you didn't request this email change, please ignore this email and your account will remain unchanged.</p>
  //             </div>
  //           </div>
  //         `
  //       };

  //       try {
  //         await transporter.sendMail(mailOptions);
  //         console.log(`Email change verification sent to: ${newEmail}`);
  //       } catch (emailError) {
  //         console.error('Error sending email change verification:', emailError);
  //         return res.status(500).json({
  //           message: 'Failed to send verification email. Please try again.'
  //         });
  //       }
  //     }

  //     // Handle file uploads
  //     const files = req && req.files;
  //     const oldPic = req.body && req.body.profilePic && req.body.profilePic.url;

  //     let fileUri = "";
  //     if (files && files.length > 0) {
  //       fileUri = `${process.env.PUBLIC_URL}/image/${files[0].filename}`;
  //     }

  //     // Handle location
  //     let location = {};
  //     if (req.body && req.body.lat && req.body.lng) {
  //       location = {
  //         lat: parseFloat(req.body.lat),
  //         lng: parseFloat(req.body.lng)
  //       };
  //     }

  //     // Update user with new data
  //     const updatedUser = await User.findOneAndUpdate(
  //       { _id: req.params.id },
  //       {
  //         ...req.body,
  //         location: location,
  //         profilePic: files && files.length > 0
  //           ? { url: fileUri }
  //           : undefined,
  //       },
  //       { new: true }
  //     );

  //     // Prepare response message
  //     let responseMessage = "Profile updated successfully.";
  //     if (isEmailChanging) {
  //       responseMessage += ` A verification email has been sent to ${newEmail}. Please verify your new email address to complete the change.`;
  //     }

  //     res.json({
  //       user: updatedUser,
  //       message: responseMessage,
  //       emailChangeRequested: isEmailChanging,
  //       pendingEmail: isEmailChanging ? newEmail : undefined
  //     });

  //     console.log("updated user==>", updatedUser);

  //   } catch (error) {
  //     console.error("Error in editUser:", error);
  //     res.status(500).json({
  //       message: 'Error updating profile. Please try again.'
  //     });
  //   }
  // },

  // Email change verification endpoint
  verifyEmailChange: async (req, res) => {
    try {
      const { token } = req.params;
      console.log("Email change verification requested for token:", token);

      // Find user with valid email change verification token
      const user = await User.findOne({
        emailVerificationToken: token,
        emailVerificationExpiry: { $gt: Date.now() },
      });

      if (!user) {
        console.log("No user found or token expired");
        return res.status(400).json({
          valid: false,
          message:
            "Email change verification link is invalid or has expired. Please request a new email change from your profile settings.",
        });
      }

      if (!user.pendingEmail) {
        console.log("No pending email found for user");
        return res.status(400).json({
          valid: false,
          message: "No pending email change found.",
        });
      }

      const oldEmail = user.email;
      const newEmail = user.pendingEmail;

      // Double-check that the new email doesn't conflict with another user
      const conflictingUser = await User.findOne({
        email: newEmail,
        _id: { $ne: user._id },
      });

      if (conflictingUser) {
        console.log("Email conflict detected during verification");

        user.pendingEmail = undefined;
        user.emailVerificationToken = undefined;
        user.emailVerificationExpiry = undefined;
        await user.save();

        // const updatedUser = await User.findOneAndUpdate(
        //   { _id: user._id },
        //   {
        //   pendingEmail:undefined,
        //   emailVerificationToken:undefined,
        //   emailVerificationExpiry:undefined
        //   },
        //   { new: true }
        // );

        return res.status(400).json({
          valid: false,
          message:
            "This email address is now being used by another account. Please choose a different email.",
        });
      }

      // Update the user's email and clear verification fields
      user.email = newEmail;
      user.pendingEmail = undefined;
      user.emailVerificationToken = undefined;
      user.emailVerificationExpiry = undefined;
      user.emailVerified = true; // Ensure email verification status remains true
      await user.save();

      // const updatedUser = await User.findOneAndUpdate(
      //   { _id: user._id },
      //   {
      //     email: newEmail,
      //     pendingEmail: undefined,
      //     emailVerificationToken: undefined,
      //     emailVerificationExpiry: undefined,
      //     emailVerified: true
      //   },
      //   { new: true }
      // );
      console.log(
        `Email successfully changed from ${oldEmail} to ${newEmail} for user ${user._id}`
      );

      // Send confirmation email to the NEW email (now the user's active email)
      const confirmationMailOptions = {
        to: newEmail,
        from: process.env.EMAIL_FROM,
        subject: "Email Change Confirmed - Reweard",
        html: `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background-color: #d4edda; padding: 20px; text-align: center;">
            <h1 style="color: #155724; margin: 0;">✅ Email Change Confirmed</h1>
          </div>
          
          <div style="padding: 30px;">
            <h2>Hello ${user.fName || "there"}!</h2>
            <p><strong>Your email address has been successfully updated!</strong></p>
            
            <div style="background-color: #f8f9fa; padding: 15px; border-radius: 6px; margin: 20px 0;">
              <p style="margin: 0;"><strong>Previous email:</strong> ${oldEmail}</p>
              <p style="margin: 5px 0 0 0;"><strong>New email:</strong> ${newEmail}</p>
            </div>
            
            <p>You can now use <strong>${newEmail}</strong> to log in to your Reweard account.</p>
            
            <div style="background-color: #fff3cd; border: 1px solid #ffeaa7; padding: 15px; border-radius: 6px; margin: 20px 0;">
              <p style="margin: 0; color: #856404;"><strong>Security Notice:</strong> If you didn't request this email change, please contact our support team immediately.</p>
            </div>
            
            <p style="color: #6c757d; font-size: 14px;">Thank you for keeping your account information up to date!</p>
          </div>
        </div>
      `,
      };

      try {
        await transporter.sendMail(confirmationMailOptions);
        console.log(`Email change confirmation sent to: ${newEmail}`);
      } catch (emailError) {
        console.error("Error sending email change confirmation:", emailError);
        // Don't fail the request if confirmation email fails
      }

      // Also send a notification to the old email (if different and still accessible)
      if (oldEmail !== newEmail) {
        const oldEmailNotification = {
          to: oldEmail,
          from: process.env.EMAIL_FROM,
          subject: "Email Address Changed - Reweard Account",
          html: `
          <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
            <div style="background-color: #f8d7da; padding: 20px; text-align: center;">
              <h1 style="color: #721c24; margin: 0;">⚠️ Email Address Changed</h1>
            </div>
            
            <div style="padding: 30px;">
              <h2>Hello ${user.fName || "there"}!</h2>
              <p>This is a security notification to inform you that the email address associated with your Reweard account has been changed.</p>
              
              <div style="background-color: #f8f9fa; padding: 15px; border-radius: 6px; margin: 20px 0;">
                <p style="margin: 0;"><strong>Old email (this address):</strong> ${oldEmail}</p>
                <p style="margin: 5px 0 0 0;"><strong>New email:</strong> ${newEmail}</p>
                <p style="margin: 5px 0 0 0;"><strong>Changed on:</strong> ${new Date().toLocaleString()}</p>
              </div>
              
              <div style="background-color: #f8d7da; border: 1px solid #f5c6cb; padding: 15px; border-radius: 6px; margin: 20px 0;">
                <p style="margin: 0; color: #721c24;"><strong>⚠️ IMPORTANT:</strong> If you did not request this change, your account may have been compromised. Please contact our support team immediately.</p>
              </div>
              
              <p>You will no longer receive notifications at this email address (${oldEmail}).</p>
              
              <p style="color: #6c757d; font-size: 14px;">This is an automated security notification.</p>
            </div>
          </div>
        `,
        };

        try {
          await transporter.sendMail(oldEmailNotification);
          console.log(
            `Email change notification sent to old email: ${oldEmail}`
          );
        } catch (emailError) {
          console.error("Error sending old email notification:", emailError);
          // Don't fail the request if old email notification fails
        }
      }

      res.status(200).json({
        valid: true,
        message:
          "Email address successfully updated! You can now use your new email to log in.",
        oldEmail: oldEmail,
        newEmail: newEmail,
      });
    } catch (error) {
      console.error("Email change verification error:", error);
      res.status(500).json({
        valid: false,
        message:
          "Error updating email address. Please try again or contact support.",
      });
    }
  },

  // Cancel pending email change
  cancelEmailChange: async (req, res) => {
    try {
      const { userToken } = req.cookies;
      if (!userToken) {
        return res.status(400).json({ message: "Token not found." });
      }

      const decodedToken = jwt.verify(userToken, process.env.jwt);
      const userId = decodedToken.id;

      const user = await User.findById(userId);
      if (!user) {
        return res.status(404).json({ message: "User not found." });
      }

      if (!user.pendingEmail) {
        return res
          .status(400)
          .json({ message: "No pending email change found." });
      }

      const pendingEmail = user.pendingEmail;

      // Clear the pending email change
      user.pendingEmail = undefined;
      user.emailVerificationToken = undefined;
      user.emailVerificationExpiry = undefined;
      await user.save();

      res.status(200).json({
        message: `Email change to ${pendingEmail} has been cancelled.`,
        currentEmail: user.email,
      });
    } catch (error) {
      console.error("Cancel email change error:", error);
      res.status(500).json({
        message: "Error cancelling email change. Please try again.",
      });
    }
  },
  //   editUser0:async (req, res) => {
  //     const { userToken } = req.cookies;
  //     if (!userToken) {
  //       return res.status(400).json({ message: "Token not found." });
  //     }
  //         const decodedToken = jwt.verify(userToken, process.env.jwt);
  //     const loggedId = decodedToken.id;
  //     const targetId = req.params.id;

  //     const isOwner = loggedId === targetId;

  //     if (!isOwner) {
  //       return res.status(403).json({ message: "You are not authorized to edit this user." });
  //     }
  //     console.log("THIS IS REQ FILE update =====>", req.files);
  //     console.log("THIS IS REQ BODY update =====>", req.body);
  //     // console.log('THIS IS REQ BODY PICS =====>', req.body.itemPics);
  //     // if (req.files) {

  //     //     files = req.files;
  //     // }
  //     // else {
  //     //     files = false;
  //     // }
  //     // let images = []
  //     // if (files !== false && files.length > 0) {
  //     //     files.forEach((file) => {
  //     //         const  base64String = file.buffer.toString("base64");
  //     //         image = {url:`data:${file.mimetype};base64,${base64String}` }
  //     //     })
  //     // }
  //     if (req.body.email){
  //       const userFromDb = await User.findOne({ email: req.body.email });
  //       if (userFromDb && userFromDb._id.toString() !== loggedId) {
  //         return res
  //         .status(400)
  //         .json({ email: { message: "Email Already Exist. Try to Login." } });
  //       }
  //     }

  //     const files = req && req.files;
  //     // const oldPics = req.body.itemPics
  //     const oldPic = req.body && req.body.profilePic && req.body.profilePic.url
  //       // 👇 1. Use new uploaded image
  //       let fileUri =""
  //   if (files && files.length > 0) {
  //     fileUri = `${process.env.PUBLIC_URL}/image/${files[0].filename}`
  //   }

  // let location = {}
  //   if (req.body && req.body.lat && req.body.lng) {
  //     location = {
  //     lat: parseFloat(req.body.lat),
  //     lng: parseFloat(req.body.lng)
  //   }
  //   }

  //   // 👇 2. If no new file, but old image is provided, reuse it
  //   // else   {
  //   //   profilePic = { url: oldPic };
  //   // }

  //   // 👇 3. If no image at all, null out the field

  //       // console.log("inbefore findoneAndUpdate", imageUrl, oldPic, files);

  //     User.findOneAndUpdate(
  //       { _id: req.params.id },
  //       {
  //         ...req.body,
  //         location: location,
  //           profilePic: files && files.length > 0
  //     ? { url: fileUri}
  //       : undefined,
  //       },
  //       {new:true}
  //       //     {new: true,
  //       //     runValidators: true,
  //       // }
  //     )
  //       .then((updatedDoc) => {
  //         res.json(updatedDoc);
  //         console.log("updated user==>", updatedDoc);
  //       })
  //       .catch((err) => {
  //         console.error("Error in editUser:", err);
  //         res.status(400).json(err)});
  //   },
  deleteUser: (req, res) => {
    const { userToken } = req.cookies;
    if (!userToken) {
      return res.status(400).json({ message: "Token not found." });
    }
    const decodedToken = jwt.verify(userToken, process.env.jwt);
    const loggedId = decodedToken.id;
    const targetId = req.params.id;

    const isOwner = loggedId === targetId;

    if (!isOwner) {
      return res
        .status(403)
        .json({ message: "You are not authorized to edit this user." });
    }
    User.deleteOne({ _id: req.params.id })
      .then((DeletedDoc) => {
        res.json(DeletedDoc);
      })
      .catch((err) => res.json(err));
  },

  registerMod: async (req, res) => {
    try {
      const userFromDb = await User.findOne({ email: req.body.email });
      if (userFromDb) {
        return res
          .status(400)
          .json({ email: { message: "Email Already Exist. Try to Login." } });
      }
      console.log("this is reg ==>", req.body);
      req.body.isAdmin = false; // Set isAdmin to true for mod registration
      const user = await User.create(req.body);
      const userToken = jwt.sign({ id: user._id }, process.env.jwt);
      res
        .status(201)
        .cookie("userToken", userToken, onlineConfig)
        .json({ token: userToken });
      // res.status(201).json(user);
    } catch (error) {
      res.status(400).json(error.errors);
    }
  },
  loginMod: async (req, res) => {
    const userFromDb = await User.findOne({ email: req.body.email });
    if (!userFromDb) {
      return (
        res
          .status(400)
          // .json({password:{message:""}, email: { message: "Email doesn't exist" } });            { id: userFromDb._id, isAdmin: userFromDb.isAdmin },

          .json({ email: { message: "Email doesn't exist" } })
      );
    } else {
      try {
        const compareResult = await bcrypt.compare(
          req.body.password,
          userFromDb.password
        );
        if (!compareResult) {
          return (
            res
              .status(400)
              // .json({ email:{message:""}, password: { message: "Wrong password" } });
              .json({ password: { message: "Wrong password" } })
          );
        }
        if (!userFromDb.isAdmin) {
          return res
            .status(403)
            .json({ message: "You are not authorized to access this." });
        } else {
          const userToken = jwt.sign(
            { id: userFromDb._id, isAdmin: userFromDb.isAdmin },
            process.env.jwt
          );
          return res
            .status(200)
            .cookie("userToken", userToken, onlineConfig)
            .json({ token: userToken });
        }
      } catch (error) {
        res.status(400).json(error);
      }
    }
  },
  logoutMod: async (req, res) => {
    const { userToken } = req.cookies;
    if (!userToken) {
      return res.status(400).json({ message: "Token not found." });
    }

    UserId = jwt.verify(userToken, process.env.jwt).id;
    const userFromDb = await User.findOne({ id: userId });
    if (!userFromDb) {
      return res.status(400).json({ message: "User not found." });
    }
    const isAdmin = userFromDb.isAdmin;
    if (!isAdmin) {
      return res
        .status(403)
        .json({ message: "You are not authorized to access this." });
    }
    try {
      res.clearCookie("userToken");
      res.status(200).json({ message: "User Logged out successfully." });
    } catch (error) {
      res.status(400).json(error);
    }
  },
  getLoggedUserMod: async (req, res) => {
    const { userToken } = req.cookies;

    if (!userToken) {
      return res.status(400).json({ message: "Token not found." });
    }

    try {
      const token = jwt.verify(userToken, process.env.jwt);
      // console.log('TOKEN : ', token);
      const loggedUser = await User.findById(token.id).select(
        "-password -createdAt"
      );
      if (!loggedUser.isAdmin) {
        return res
          .status(403)
          .json({ message: "You are not authorized to access this." });
      }
      // .populate("itemsHistory")
      // .populate({
      //                                 path:"itemsHistory",
      //                                 // match: { status: 1 }
      //                             }
      //                                 )
      // console.log("logged user from /logged route ===>", loggedUser);
      return res.status(200).json(loggedUser);
    } catch (error) {
      res.status(400).json(error);
    }
  },
  // getLoggedUserWithNotes : async (req,res) => {
  //     const {userToken} = req.cookies
  //     if(!userToken){
  //         return res.status(400).json({message:'Token not found.'})
  //     }
  //     try {
  //         const token = jwt.verify(userToken, process.env.jwt)
  //         console.log('TOKEN : ', token);
  //         const loggedUser  =  await User.findById(token.id).select('-password -createdAt').populate('notes')
  //         return res.status(200).json(loggedUser)
  //     } catch (error) {
  //         res.status(400).json(error)
  //     }
  // }

  findAllUsersMod1: (req, res) => {
    try {
      const { userToken } = req.cookies;
      if (!userToken) {
        return res.status(400).json({ message: "Token not found." });
      }
      const { page, limit, sortField, sortOrder } = req.query;

      const pageNumber = parseInt(page);
      const pageSize = parseInt(limit);
      const decodedToken = jwt.verify(userToken, process.env.jwt);
      const loggedInUserId = decodedToken.id;

      // const populateOptions = {
      //   path: "itemsHistory",
      //   match: {
      //     $and: [
      //       { status: { $ne: "5", } }, // Always exclude status: 3
      //       // ...(isOwner ? [] : [{ status: 1  }]), // If not owner, only show status: 1
      //   ...(isOwner ? [] : [{ status: { $in: ["0", "1","2",'3'] } }]), // If not owner, show only status 0, 1, 2, 3
      //     ],
      //   },
      // };

      const fuckpopulation = {
        path: "itemsHistory",
        match: (function () {
          return {
            $and: [
              { status: { $ne: "5" } }, // Always exclude status 5
              {
                $or: [
                  // Owner can see all except 5
                  // Owner: all except status 5
                  { "user.id": loggedInUserId },
                  // Not owner: only status 0–3
                  {
                    $and: [
                      { "user.id": { $ne: loggedInUserId } },
                      { status: { $in: ["0", "1", "2", "3"] } },
                    ],
                  },
                ],
              },
            ],
          };
        })(),
      };
      let users = User.find()
        .select("-password   -createdAt")
        .populate(fuckpopulation);

      const total = users.length;
      const paginated = users.slice(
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
    } catch (error) {
      console.error("Error in findAllUsersMod0:", error);
      return res.status(500).json({ message: "Internal server error." });
    }
  },
  findAllUsersMod: async (req, res) => {
    try {
      const { userToken } = req.cookies;
      if (!userToken) {
        return res.status(400).json({ message: "Token not found." });
      }

      const { page = 0, limit = 10 } = req.query;

      const pageNumber = parseInt(page);
      const pageSize = parseInt(limit);

      const decodedToken = jwt.verify(userToken, process.env.jwt);
      const loggedInUserId = decodedToken.id;

      const population = {
        path: "itemsHistory",
        match: {
          $and: [
            { status: { $ne: "5" } },
            {
              $or: [
                { "user.id": loggedInUserId },
                {
                  $and: [
                    { "user.id": { $ne: loggedInUserId } },
                    { status: { $in: ["0", "1", "2", "3"] } },
                  ],
                },
              ],
            },
          ],
        },
      };

      const users = await User.find()
        .select("-password -createdAt")
        .populate(population); // ✅ awaited here

      const total = users.length;
      const paginated = users.slice(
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
    } catch (error) {
      console.error("Error in findAllUsersMod0:", error);
      return res.status(500).json({ message: "Internal server error." });
    }
  },
  //  findAllUsersMod: async (req, res) => {
  //     const { userToken } = req.cookies;
  //     if (!userToken) {
  //       return res.status(400).json({ message: "Token not found." });
  //     }
  //     try {

  //     const decodedToken = jwt.verify(userToken, process.env.jwt);
  //     const tokenId = decodedToken.id;
  //     const userId = req.params.id;
  //     // const populateOptions = {
  //     //   path: "itemsHistory",
  //     //   ...(userId !== tokenId && { match: { status: "1" } }),
  //     // };

  //     const isOwner = tokenId === req.params.id;

  //     const populateOptions = {
  //       path: "itemsHistory",
  //       match: {
  //         $and: [
  //           { status: { $ne: 3 } }, // Always exclude status: 3
  //           ...(isOwner ? [] : [{ status: 1 }]), // If not owner, only show status: 1
  //         ],
  //       },
  //     };

  //     User.findOne({ _id: req.params.id })
  //       .select("-password -createdAt ")
  //       .populate(populateOptions)
  //       .then(async (response) => {
  //         // console.log("beginning of findone , response ===>", response);
  //         const oneUser = response.toObject();
  //         // console.log("oneUser after objectifying ===>", oneUser);
  //         console.log("before isowner", isOwner);
  //         if (!isOwner) {
  //           console.log("inside owner condition");
  //           if (!oneUser.showEmail) delete oneUser.email;
  //           if (!oneUser.showPhone) delete oneUser.phone;
  //           if (!oneUser.showAdress) delete oneUser.adress;
  //         }
  //         // const userWithData =  await {
  //         //     ...oneUser,
  //         //     ...(showEmail  && { email: oneUser.email}),
  //         //     ...(showPhone && { phone: oneUser.phone}),
  //         //     ...(showAddress && { address: oneUser.address})
  //         // }

  //         // console.log("oneUser data==>", oneUser);
  //         // console.log("oneUser ===>", oneUser);
  //         res.json(oneUser);
  //       })
  //       .catch((err) => res.json(err));  }
  //     catch (error) {
  //       console.error("Error in findOneUserByIdMod:", error);
  //       return res.status(500).json({ message: "Internal server error." });
  //     }
  //   },
  findOneUserByIdMod: (req, res) => {
    const { userToken } = req.cookies;
    if (!userToken) {
      return res.status(400).json({ message: "Token not found." });
    }
    const decodedToken = jwt.verify(userToken, process.env.jwt);
    const tokenId = decodedToken.id;
    const userId = req.params.id;
    // const populateOptions = {
    //   path: "itemsHistory",
    //   ...(userId !== tokenId && { match: { status: "1" } }),
    // };

    // const isOwner = tokenId === req.params.id;

    // const populateOptions = {
    //   path: "itemsHistory",
    //   match: {R"e==
    //     $and: [
    //       { status: { $ne: "5" } }, // Always exclude status: 5
    //       ...(tokenId === req.params.id ? [] : [{ $ne: "4" }]),
    //     ],
    //   },
    // };

    const populateOptions = {
      path: "itemsHistory",
      match: {
        status: {
          $nin: tokenId === req.params.id ? ["5"] : ["4", "5"],
        },
      },
    };

    User.findOne({ _id: req.params.id })
      .select("-password -createdAt ")
      .populate(populateOptions)
      .then(async (response) => {
        // console.log("beginning of findone , response ===>", response);
        const oneUser = response.toObject();
        // console.log("oneUser after objectifying ===>", oneUser)

        // console.log("before isowner", isOwner);
        // if (!isOwner) {
        //   console.log("inside owner condition");
        //   if (!oneUser.showEmail) delete oneUser.email;
        //   if (!oneUser.showPhone) delete oneUser.phone;
        //   if (!oneUser.showAdress) delete oneUser.adress;
        // }

        // const userWithData =  await {
        //     ...oneUser,
        //     ...(showEmail  && { email: oneUser.email}),
        //     ...(showPhone && { phone: oneUser.phone}),
        //     ...(showAddress && { address: oneUser.address})
        // }

        // console.log("oneUser data==>", oneUser);
        // console.log("oneUser ===>", oneUser);
        res.json(oneUser);
      })
      .catch((err) => res.json(err));
  },
  editUserMod: (req, res) => {
    const { userToken } = req.cookies;
    if (!userToken) {
      return res.status(400).json({ message: "Token not found." });
    }
    console.log("THIS IS REQ FILE update =====>", req.files);
    console.log("THIS IS REQ BODY update =====>", req.body);
    // console.log('THIS IS REQ BODY PICS =====>', req.body.itemPics);
    // if (req.files) {

    //     files = req.files;
    // }
    // else {
    //     files = false;
    // }
    // let images = []
    // if (files !== false && files.length > 0) {
    //     files.forEach((file) => {
    //         const  base64String = file.buffer.toString("base64");
    //         image = {url:`data:${file.mimetype};base64,${base64String}` }
    //     })
    // }

    const files = req.files;
    // const oldPics = req.body.itemPics
    // const oldPic = JSON.parse(req.body.profilePic);
    const oldPic = req.body.profilePic.url;

    const imageUrl = files &&
      files.length > 0 && {
        url: `${process.env.PUBLIC_URL}/image/${files[0].filename}`,
      };
    // && files.map((file) => ({
    //   url: `/image/${file.filename}`,
    //   }));

    User.findOneAndUpdate(
      { _id: req.params.id },
      {
        ...req.body,
        ...(files && files.length > 0
          ? { profilePic: imageUrl }
          : { profilePic: { url: oldPic } }),
      }
      //     {new: true,
      //     runValidators: true,
      // }
    )
      .then((updatedDoc) => {
        res.json(updatedDoc);
        console.log("updated user==>", updatedDoc);
      })
      .catch((err) => res.status(400).json(err));
  },
  deleteUserMod: async (req, res) => {
    const { userToken } = req.cookies;
    if (!userToken) {
      return res.status(400).json({ message: "Token not found." });
    }
    try {
      const userId = req.params.id;

      // Delete the user
      const deletedUser = await User.findByIdAndDelete(userId);
      if (!deletedUser) {
        return res.status(404).json({ message: "User not found." });
      }

      // Update all items that belong to this user
      await Item.updateMany({ "user.id": userId }, { $set: { status: "5" } });

      return res.json({
        message: "User deleted and their items set to status 5.",
      });
    } catch (error) {
      console.error("Error deleting user and updating items:", error);
      return res.status(500).json({ message: "Internal server error." });
    }
  },
};
