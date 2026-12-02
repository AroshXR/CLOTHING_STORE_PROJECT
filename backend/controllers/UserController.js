

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const User = require("../models/User");


const sanitizeUser = (user) => {
    if (!user) {
        return null;
    }

    const data = user.toObject ? user.toObject() : user;
    delete data.password;
    return data;
};

const isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

// Retrieve all users (admin consumption)
const getAllUsers = async (request, response) => {
    try {
        const users = await User.find().select("-password").sort({ createdAt: -1 }).lean();
        return response.status(200).json({ status: "ok", users });
    } catch (error) {
        console.error("Failed to fetch users:", error);
        return response.status(500).json({ status: "error", message: "Unable to fetch users" });
    }
};

const validatePassword = (password) => {
    if (typeof password !== 'string' || password.length < 8) {
        return 'Password must be a string of at least 8 characters';
    }
    if (Buffer.byteLength(password, 'utf8') > 72) {
        return 'Password cannot exceed 72 bytes';
    }
    return null;
};

// Create user (admin onboarding)
const addUsers = async (request, response) => {
    const { username, address, email, password, type, phoneNumber } = request.body;

    if (!User.schema.path('type').enumValues.includes(type)) {
        return response.status(400).json({ status: "error", message: "Choose a supported account type" });
    }

    const normalizedUsername = typeof username === 'string' ? username.trim() : '';
    const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
    if (!normalizedUsername || !address || !normalizedEmail || !password || !type) {
        return response.status(400).json({
            status: "error",
            message: "Username, address, email, password, and type are required"
        });
    }

    const passwordError = validatePassword(password);
    if (passwordError) {
        return response.status(400).json({ status: "error", message: passwordError });
    }

    try {
        const existing = await User.findOne({
            $or: [{ username: normalizedUsername }, { email: normalizedEmail }]
        });

        if (existing) {
            return response.status(409).json({
                status: "error",
                message: "A user with the same username or email already exists"
            });
        }

        const hashedPassword = await bcrypt.hash(password, 10);
        const user = await User.create({
            username: normalizedUsername,
            address,
            email: normalizedEmail,
            password: hashedPassword,
            type,
            role: type === 'Admin' ? 'admin' : 'customer',
            phoneNumber
        });

        return response.status(201).json({ status: "ok", user: sanitizeUser(user) });
    } catch (error) {
        if (error.code === 11000) {
            return response.status(409).json({
                status: "error",
                message: "A user with the same username or email already exists"
            });
        }
        if (error.name === "ValidationError") {
            return response.status(400).json({ status: "error", message: error.message });
        }
        console.error("Failed to create user:", error);
        return response.status(500).json({ status: "error", message: "Unable to add user" });
    }
};

// Retrieve single user
const getById = async (request, response) => {
    const { id } = request.params;

    if (!isValidObjectId(id)) {
        return response.status(400).json({ status: "error", message: "Invalid user ID format" });
    }

    try {
        const user = await User.findById(id).select("-password");
        if (!user) {
            return response.status(404).json({ status: "error", message: "User not found" });
        }

        return response.status(200).json({ status: "ok", user: sanitizeUser(user) });
    } catch (error) {
        console.error("Failed to fetch user:", error);
        return response.status(500).json({ status: "error", message: "Error finding user" });
    }
};

// Update user core details
const updateUser = async (request, response) => {
    const { id } = request.params;

    if (!isValidObjectId(id)) {
        return response.status(400).json({ status: "error", message: "Invalid user ID format" });
    }

    const {
        username,
        address,
        email,
        password,
        type,
        phoneNumber,
        identityEvidence,
        identityNotes
    } = request.body;

    const updatePayload = {};

    if (type !== undefined && !User.schema.path('type').enumValues.includes(type)) {
        return response.status(400).json({ status: "error", message: "Choose a supported account type" });
    }

    if (username !== undefined) updatePayload.username = typeof username === 'string' ? username.trim() : username;
    if (address !== undefined) updatePayload.address = address;
    if (email !== undefined) updatePayload.email = typeof email === 'string' ? email.trim().toLowerCase() : email;
    if (phoneNumber !== undefined) updatePayload.phoneNumber = phoneNumber;
    if (identityEvidence !== undefined) updatePayload.identityEvidence = identityEvidence;
    if (identityNotes !== undefined) updatePayload.identityNotes = identityNotes;

    try {
        if (type !== undefined) {
            updatePayload.type = type;
            if (type === 'Admin') {
                updatePayload.role = 'admin';
            } else if (request.body.role && ['customer', 'owner'].includes(request.body.role)) {
                updatePayload.role = request.body.role;
            } else {
                const existingTarget = await User.findById(id).select('role').lean();
                updatePayload.role = existingTarget?.role === 'owner' && type === 'Customer' ? 'owner' : 'customer';
            }
        }

        if (password !== undefined && password !== '') {
            const passwordError = validatePassword(password);
            if (passwordError) {
                return response.status(400).json({ status: "error", message: passwordError });
            }
            updatePayload.password = await bcrypt.hash(password, 10);
        }

        const updatedUser = await User.findByIdAndUpdate(
            id,
            { $set: updatePayload },
            { new: true, runValidators: true }
        ).select("-password");

        if (!updatedUser) {
            return response.status(404).json({ status: "error", message: "User not found" });
        }

        return response.status(200).json({ status: "ok", user: sanitizeUser(updatedUser) });
    } catch (error) {
        if (error.code === 11000) {
            return response.status(409).json({
                status: "error",
                message: "A user with the same username or email already exists"
            });
        }
        if (error.name === "ValidationError") {
            return response.status(400).json({ status: "error", message: error.message });
        }
        console.error("Failed to update user:", error);
        return response.status(500).json({ status: "error", message: "Error updating user" });
    }
};

// Delete user
const deleteUser = async (request, response) => {
    const { id } = request.params;

    if (!isValidObjectId(id)) {
        return response.status(400).json({ status: "error", message: "Invalid user ID format" });
    }

    try {
        const user = await User.findByIdAndDelete(id);
        if (!user) {
            return response.status(404).json({ status: "error", message: "User not found" });
        }

        return response.status(200).json({ status: "ok", message: "User deleted successfully" });
    } catch (error) {
        console.error("Failed to delete user:", error);
        return response.status(500).json({ status: "error", message: "Error deleting user" });
    }
};

// Submit identity verification request (user action)
const submitIdentityVerification = async (request, response) => {
    const { id } = request.params;
    const { identityEvidence, identityNotes } = request.body;

    if (!isValidObjectId(id)) {
        return response.status(400).json({ status: "error", message: "Invalid user ID format" });
    }

    if (!identityEvidence) {
        return response.status(400).json({ status: "error", message: "Identity evidence is required" });
    }

    try {
        const updatedUser = await User.findByIdAndUpdate(
            id,
            {
                $set: {
                    identityEvidence,
                    identityNotes: identityNotes || undefined,
                    identityStatus: "pending",
                    identitySubmittedAt: new Date(),
                    identityReviewedAt: null,
                    identityReviewer: null
                }
            },
            { new: true }
        ).select("-password");

        if (!updatedUser) {
            return response.status(404).json({ status: "error", message: "User not found" });
        }

        return response.status(200).json({ status: "ok", user: sanitizeUser(updatedUser) });
    } catch (error) {
        console.error("Failed to submit identity verification:", error);
        return response.status(500).json({ status: "error", message: "Unable to submit identity verification" });
    }
};

// Retrieve profile for the authenticated user
const getCurrentUser = (request, response) => {
    const user = request.user;

    if (!user) {
        return response.status(401).json({ status: "error", message: "Not authenticated" });
    }

    return response.status(200).json({ status: "ok", user: sanitizeUser(user) });
};

// Update appearance preferences for the authenticated user
const updatePreferences = async (request, response) => {
    if (!request.user?._id) return response.status(401).json({ status: 'error', message: 'Not authenticated' });
    const { theme } = request.body || {};
    if (!['light', 'dark'].includes(theme)) return response.status(400).json({ status: 'error', message: 'Choose Light or Dark theme' });
    try {
        // Preferences always belong to the authenticated account; ignore submitted IDs and profile fields.
        const user = await User.findByIdAndUpdate(request.user._id, { $set: { theme } }, { new: true, runValidators: true }).select('theme');
        if (!user) return response.status(404).json({ status: 'error', message: 'User not found' });
        return response.status(200).json({ status: 'ok', preferences: { theme: user.theme } });
    } catch (error) {
        console.error('Failed to save preferences:', error);
        return response.status(500).json({ status: 'error', message: 'Unable to save your theme. Please try again.' });
    }
};

// Update profile for the authenticated user
const updateCurrentUser = async (request, response) => {
    const user = request.user;
    if (!user) {
        return response.status(401).json({ status: "error", message: "Not authenticated" });
    }

    const userId = user._id;
    const {
        username,
        address,
        email,
        password,
        phoneNumber
    } = request.body;

    const updatePayload = {};

    if (username !== undefined) {
        if (typeof username !== 'string' || !username.trim()) {
            return response.status(400).json({ status: "error", message: "Invalid username" });
        }
        updatePayload.username = username.trim();
    }
    if (address !== undefined) {
        if (typeof address !== 'string') {
            return response.status(400).json({ status: "error", message: "Invalid address" });
        }
        updatePayload.address = address.trim();
    }
    if (email !== undefined) {
        if (typeof email !== 'string' || !email.trim()) {
            return response.status(400).json({ status: "error", message: "Invalid email" });
        }
        updatePayload.email = email.trim().toLowerCase();
    }
    if (phoneNumber !== undefined) {
        if (typeof phoneNumber !== 'string') {
            return response.status(400).json({ status: "error", message: "Invalid phone number" });
        }
        updatePayload.phoneNumber = phoneNumber.trim();
    }

    if (!password && Object.keys(updatePayload).length === 0) {
        return response.status(400).json({ status: "error", message: "No updates provided" });
    }

    try {
        const conflictChecks = [];
        if (Object.prototype.hasOwnProperty.call(updatePayload, 'username')) {
            conflictChecks.push({ username: updatePayload.username });
        }
        if (Object.prototype.hasOwnProperty.call(updatePayload, 'email')) {
            conflictChecks.push({ email: updatePayload.email });
        }
        if (conflictChecks.length) {
            const existing = await User.findOne({ $or: conflictChecks, _id: { $ne: userId } }).select('username email').lean();
            if (existing) {
                const isUsername = existing.username === updatePayload.username;
                return response.status(409).json({
                    status: "error",
                    message: isUsername ? "Username is already taken" : "Email is already in use"
                });
            }
        }

        if (password !== undefined && password !== '') {
            const passwordError = validatePassword(password);
            if (passwordError) {
                return response.status(400).json({ status: "error", message: passwordError });
            }
            updatePayload.password = await bcrypt.hash(password, 10);
        }

        const updatedUser = await User.findByIdAndUpdate(
            userId,
            { $set: updatePayload },
            { new: true, runValidators: true }
        ).select('-password');

        if (!updatedUser) {
            return response.status(404).json({ status: "error", message: "User not found" });
        }

        return response.status(200).json({ status: "ok", user: sanitizeUser(updatedUser) });
    } catch (error) {
        if (error.code === 11000) {
            return response.status(409).json({
                status: "error",
                message: "A user with the same username or email already exists"
            });
        }
        if (error.name === "ValidationError") {
            return response.status(400).json({ status: "error", message: error.message });
        }
        console.error("Failed to update current user:", error);
        return response.status(500).json({ status: "error", message: "Error updating profile" });
    }
};

// Delete the authenticated user's account
const deleteCurrentUser = async (request, response) => {
    const user = request.user;
    if (!user) {
        return response.status(401).json({ status: "error", message: "Not authenticated" });
    }

    try {
        const deleted = await User.findByIdAndDelete(user._id);
        if (!deleted) {
            return response.status(404).json({ status: "error", message: "User not found" });
        }
        return response.status(200).json({ status: "ok", message: "Account deleted successfully" });
    } catch (error) {
        console.error("Failed to delete current user:", error);
        return response.status(500).json({ status: "error", message: "Error deleting account" });
    }
};

// Update identity verification status (admin action)
const updateIdentityStatus = async (request, response) => {
    const { id } = request.params;
    const { status, reviewer, notes } = request.body;

    if (!isValidObjectId(id)) {
        return response.status(400).json({ status: "error", message: "Invalid user ID format" });
    }

    const allowedStatuses = ["unverified", "pending", "verified", "rejected"];
    if (!allowedStatuses.includes(status)) {
        return response.status(400).json({ status: "error", message: "Invalid identity status" });
    }

    const updatePayload = {
        identityStatus: status,
        identityNotes: notes
    };

    if (status === "pending") {
        updatePayload.identitySubmittedAt = new Date();
        updatePayload.identityReviewedAt = null;
        updatePayload.identityReviewer = null;
    }

    if (status === "verified" || status === "rejected") {
        updatePayload.identityReviewedAt = new Date();
        updatePayload.identityReviewer = request.user.username;
    }

    try {
        const updatedUser = await User.findByIdAndUpdate(
            id,
            { $set: updatePayload },
            { new: true }
        ).select("-password");

        if (!updatedUser) {
            return response.status(404).json({ status: "error", message: "User not found" });
        }

        // Create an in-app notification for identity status changes
        if (status === "verified" || status === "rejected") {
            try {
                const currentDate = new Date().toLocaleDateString();
                const submittedDate = updatedUser.identitySubmittedAt ? new Date(updatedUser.identitySubmittedAt).toLocaleDateString() : 'N/A';
                
                const notificationMessage = status === 'verified' 
                    ? `🎉 IDENTITY VERIFICATION APPROVED!

🆔 Verification Details:
• Account: ${updatedUser.username}
• Email: ${updatedUser.email}
• Submitted: ${submittedDate}
• Reviewed: ${currentDate}
• Reviewer: ${reviewer || 'Admin'}

✅ What This Means:
• Your identity has been successfully verified
• You now have full access to all platform features
• Your account is fully activated
• You can proceed with all services

${notes ? `📝 Admin Notes: ${notes}` : ''}

🎯 Next Steps:
• Explore all available features
• Complete your profile if needed
• Start using our services with confidence

Welcome to our verified community! 🚀`
                    : `❌ IDENTITY VERIFICATION REJECTED

🆔 Verification Details:
• Account: ${updatedUser.username}
• Email: ${updatedUser.email}
• Submitted: ${submittedDate}
• Reviewed: ${currentDate}
• Reviewer: ${reviewer || 'Admin'}

📝 Reason for Rejection:
${notes || 'Please contact support for more information about the rejection reason.'}

🔄 What You Can Do:
• Review the rejection reason carefully
• Gather the required documentation
• Contact our support team for guidance
• Resubmit your verification when ready

📞 Need Help?
Contact our support team for assistance with the verification process.

Don't give up - we're here to help! 💪`;
                
                await User.findByIdAndUpdate(
                    id,
                    {
                        $push: {
                            notifications: {
                                message: notificationMessage,
                                level: status === 'verified' ? 'success' : 'error',
                                read: false,
                                createdAt: new Date(),
                                metadata: {
                                    userId: id,
                                    identityStatus: status,
                                    reviewer: reviewer || 'Admin',
                                    submittedDate: updatedUser.identitySubmittedAt,
                                    reviewedDate: new Date(),
                                    notes: notes || null,
                                    type: 'identity_verification_update'
                                }
                            }
                        }
                    }
                );
                console.log(`✅ Created detailed identity verification notification for user ${id} - Status: ${status}`);
            } catch (notifyErr) {
                console.warn("⚠️ Failed to create identity verification notification:", notifyErr?.message);
            }
        }

        return response.status(200).json({ status: "ok", user: sanitizeUser(updatedUser) });
    } catch (error) {
        console.error("Failed to update identity status:", error);
        return response.status(500).json({ status: "error", message: "Unable to update identity status" });
    }
};

// Retrieve notifications for user
const getUserNotifications = async (request, response) => {
    const { id } = request.params;

    if (!isValidObjectId(id)) {
        return response.status(400).json({ status: "error", message: "Invalid user ID format" });
    }

    try {
        const user = await User.findById(id).select("notifications");
        if (!user) {
            return response.status(404).json({ status: "error", message: "User not found" });
        }

        return response.status(200).json({ status: "ok", notifications: user.notifications });
    } catch (error) {
        console.error("Failed to fetch notifications:", error);
        return response.status(500).json({ status: "error", message: "Unable to fetch notifications" });
    }
};

// Add notification (admin action)
const createNotification = async (request, response) => {
    const { id } = request.params;
    const { message, level } = request.body;

    if (!isValidObjectId(id)) {
        return response.status(400).json({ status: "error", message: "Invalid user ID format" });
    }

    if (!message) {
        return response.status(400).json({ status: "error", message: "Notification message is required" });
    }

    const notification = {
        message,
        level: level || "info",
        read: false,
        createdAt: new Date()
    };

    try {
        const updatedUser = await User.findByIdAndUpdate(
            id,
            { $push: { notifications: notification } },
            { new: true, runValidators: true }
        ).select("notifications");

        if (!updatedUser) {
            return response.status(404).json({ status: "error", message: "User not found" });
        }

        return response.status(201).json({ status: "ok", notifications: updatedUser.notifications });
    } catch (error) {
        if (error.name === "ValidationError") {
            return response.status(400).json({ status: "error", message: error.message });
        }
        console.error("Failed to create notification:", error);
        return response.status(500).json({ status: "error", message: "Unable to create notification" });
    }
};

// Update notification (mark read/unread)
const updateNotification = async (request, response) => {
    const { id, notificationId } = request.params;
    const { read } = request.body;

    if (!isValidObjectId(id) || !isValidObjectId(notificationId)) {
        return response.status(400).json({ status: "error", message: "Invalid ID format" });
    }

    try {
        const user = await User.findOneAndUpdate(
            { _id: id, "notifications._id": notificationId },
            { $set: { "notifications.$.read": !!read } },
            { new: true }
        ).select("notifications");

        if (!user) {
            return response.status(404).json({ status: "error", message: "Notification not found" });
        }

        return response.status(200).json({ status: "ok", notifications: user.notifications });
    } catch (error) {
        console.error("Failed to update notification:", error);
        return response.status(500).json({ status: "error", message: "Unable to update notification" });
    }
};

// Delete notification
const deleteNotification = async (request, response) => {
    const { id, notificationId } = request.params;

    if (!isValidObjectId(id) || !isValidObjectId(notificationId)) {
        return response.status(400).json({ status: "error", message: "Invalid ID format" });
    }

    try {
        const user = await User.findByIdAndUpdate(
            id,
            { $pull: { notifications: { _id: notificationId } } },
            { new: true }
        ).select("notifications");

        if (!user) {
            return response.status(404).json({ status: "error", message: "Notification not found" });
        }

        return response.status(200).json({ status: "ok", notifications: user.notifications });
    } catch (error) {
        console.error("Failed to delete notification:", error);
        return response.status(500).json({ status: "error", message: "Unable to delete notification" });
    }
};





exports.getAllUsers = getAllUsers;
exports.addUsers = addUsers;
exports.getById = getById;
exports.updateUser = updateUser;
exports.deleteUser = deleteUser;
exports.submitIdentityVerification = submitIdentityVerification;
exports.updateIdentityStatus = updateIdentityStatus;
exports.getUserNotifications = getUserNotifications;
exports.createNotification = createNotification;
exports.updateNotification = updateNotification;
exports.deleteNotification = deleteNotification;
exports.getCurrentUser = getCurrentUser;
exports.updateCurrentUser = updateCurrentUser;
exports.updatePreferences = updatePreferences;
exports.deleteCurrentUser = deleteCurrentUser;
