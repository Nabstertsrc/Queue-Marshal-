const express = require('express');
const cors = require('cors');
const nodemailer = require('nodemailer');
const admin = require('firebase-admin');
const crypto = require('crypto');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const axios = require('axios');
require('dotenv').config({ path: process.env.ENV_FILE || '.env' });

// --- Email Configuration ---
const transporter = nodemailer.createTransport({
    service: process.env.EMAIL_SERVICE || 'gmail',
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});

async function sendEmail(to, subject, text, html) {
    try {
        const info = await transporter.sendMail({
            from: `"Queue Marshal" <${process.env.EMAIL_USER}>`,
            to,
            subject,
            text,
            html
        });
        console.log('Email sent: %s', info.messageId);
        return info;
    } catch (error) {
        console.error('Error sending email:', error);
        // Don't throw, just log. This shouldn't crash the withdrawal process if it fails but we should know.
    }
}

// --- Firebase Admin SDK Initialization ---
// Supports either the JSON in FIREBASE_SERVICE_ACCOUNT, or a path to the JSON
// file in FIREBASE_SERVICE_ACCOUNT_FILE (e.g. a Render secret file).
const fs = require('fs');

function loadServiceAccount() {
    if (process.env.FIREBASE_SERVICE_ACCOUNT) {
        return JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
    }
    if (process.env.FIREBASE_SERVICE_ACCOUNT_BASE64) {
        const decoded = Buffer.from(process.env.FIREBASE_SERVICE_ACCOUNT_BASE64, 'base64')
            .toString('utf8')
            .replace(/^\uFEFF/, '');
        return JSON.parse(decoded);
    }
    if (process.env.FIREBASE_SERVICE_ACCOUNT_FILE) {
        return JSON.parse(fs.readFileSync(process.env.FIREBASE_SERVICE_ACCOUNT_FILE, 'utf8'));
    }
    return null;
}

const serviceAccountConfig = (() => {
    try {
        return loadServiceAccount();
    } catch (e) {
        console.error('❌ CRITICAL ERROR: Could not read the Firebase service account.');
        console.error('Details:', e.message);
        process.exit(1);
    }
})();

if (serviceAccountConfig) {
    // Ensure private key newlines are handled correctly (common issue with environment variables)
    if (serviceAccountConfig.private_key) {
        serviceAccountConfig.private_key = serviceAccountConfig.private_key.replace(/\\n/g, '\n');
    }

    admin.initializeApp({
        credential: admin.credential.cert(serviceAccountConfig)
    });
} else {
    console.error('❌ CRITICAL ERROR: FIREBASE_SERVICE_ACCOUNT (or _FILE) is missing.');
    process.exit(1); // Crash immediately with clear error
}

const db = admin.firestore();

const app = express();
const PORT = process.env.PORT || 3001;

// Admin email - only this email can have admin access
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'nabstertsr@gmail.com';

// --- Encryption Utilities ---
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || crypto.randomBytes(32).toString('hex').slice(0, 64);
const IV_LENGTH = 16;

function encrypt(text) {
    if (!text) return text;
    const iv = crypto.randomBytes(IV_LENGTH);
    const key = Buffer.from(ENCRYPTION_KEY, 'hex');
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return iv.toString('hex') + ':' + encrypted;
}

function decrypt(text) {
    if (!text || !text.includes(':')) return text;
    const parts = text.split(':');
    const iv = Buffer.from(parts[0], 'hex');
    const key = Buffer.from(ENCRYPTION_KEY, 'hex');
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    let decrypted = decipher.update(parts[1], 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
}

function hashSensitiveData(data) {
    return crypto.createHash('sha256').update(data).digest('hex');
}

// --- Push Notification Helper ---
async function sendPushNotification(userId, title, body, data = {}) {
    try {
        const userDoc = await db.collection('users').doc(userId).get();
        if (!userDoc.exists) return;

        const userData = userDoc.data();
        const fcmToken = userData.fcmToken;

        if (!fcmToken) {
            console.log(`No FCM token for user ${userId}, skipping notification.`);
            return;
        }

        const message = {
            notification: {
                title,
                body,
            },
            data: {
                ...data,
                click_action: 'FLUTTER_NOTIFICATION_CLICK', // For some older SDKs
            },
            token: fcmToken,
        };

        const response = await admin.messaging().send(message);
        console.log('Successfully sent message:', response);
        return response;
    } catch (error) {
        console.error('Error sending push notification:', error);
    }
}

// --- Middleware ---
// CORS - MUST BE FIRST
const allowedOrigins = [
    'http://localhost:3000',
    'http://localhost:5173',
    'https://profilegenius.fun',
    'https://www.profilegenius.fun',
    'https://nabstertsrc.github.io',
    'https://queuemarshal.co.za',
    'https://www.queuemarshal.co.za'
];

if (process.env.ALLOWED_ORIGINS) {
    process.env.ALLOWED_ORIGINS.split(',').forEach(origin => {
        if (origin && !allowedOrigins.includes(origin)) {
            allowedOrigins.push(origin.trim());
        }
    });
}

app.use(cors({
    origin: (origin, callback) => {
        // Allow requests with no origin (like mobile apps or curl)
        if (!origin) return callback(null, true);

        if (allowedOrigins.indexOf(origin) !== -1) {
            callback(null, true);
        } else {
            console.warn(`Blocked by CORS: ${origin}`);
            callback(new Error('Not allowed by CORS'));
        }
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'Origin', 'X-Api-Key', 'x-api-key'],
    optionsSuccessStatus: 200
}));

// Security headers
app.use(helmet({
    crossOriginResourcePolicy: { policy: "cross-origin" },
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
}));

// AI proxy bodies can be large (documents/images) — keep the rest small.
const jsonSmall = express.json({ limit: '10kb' });
const jsonAI = express.json({ limit: '8mb' });
app.use((req, res, next) => (req.path.startsWith('/api/ai') ? jsonAI : jsonSmall)(req, res, next));

// Rate limiting
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 100, // max 100 requests per window per IP
    message: { error: 'Too many requests, please try again later.' },
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.method === 'OPTIONS' || req.path.startsWith('/api/ai'), // AI has its own limiter
});
app.use('/api/', limiter);

// Stricter rate limit for auth operations
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 20,
    message: { error: 'Too many authentication attempts. Try again later.' },
});

// Authentication middleware
const authenticate = async (req, res, next) => {
    const { authorization } = req.headers;

    if (!authorization || !authorization.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Unauthorized: No token provided.' });
    }

    const token = authorization.split('Bearer ')[1];
    try {
        const decodedToken = await admin.auth().verifyIdToken(token);
        req.user = decodedToken;
        next();
    } catch (error) {
        console.error('Error verifying token:', error.message);
        return res.status(403).json({ error: 'Forbidden: Invalid or expired token.' });
    }
};

// Admin-only middleware
const requireAdmin = async (req, res, next) => {
    try {
        const userDoc = await db.collection('users').doc(req.user.uid).get();
        if (!userDoc.exists || !userDoc.data().isAdmin) {
            return res.status(403).json({ error: 'Forbidden: Admin access required.' });
        }
        // Double-check: verify the email matches the designated admin
        if (req.user.email !== ADMIN_EMAIL) {
            return res.status(403).json({ error: 'Forbidden: Unauthorized admin access attempt.' });
        }
        req.adminUser = userDoc.data();
        next();
    } catch (error) {
        return res.status(500).json({ error: 'Server error during admin verification.' });
    }
};

// Input sanitizer
function sanitizeString(str) {
    if (typeof str !== 'string') return str;
    return str.replace(/[<>]/g, '').trim().slice(0, 500);
}


// --- API Routes ---

app.get('/api/test', (req, res) => {
    res.json({ message: 'Queue-Marshal API is running.', version: '2.0.0', timestamp: Date.now() });
});

// Health check
app.get('/api/health', (req, res) => {
    res.json({ status: 'healthy', uptime: process.uptime() });
});


// === TASK ROUTES === //

// Create a new task (Protected)
app.post('/api/tasks', authenticate, async (req, res) => {
    try {
        const { taskData, paymentMethod, isPaid } = req.body;
        const { uid } = req.user;

        if (!taskData || !paymentMethod) {
            return res.status(400).json({ error: 'Missing task data or payment method.' });
        }

        const title = sanitizeString(taskData.title);
        const description = sanitizeString(taskData.description);
        const { location, fee, duration, appCommission, vatRate, totalFee } = taskData;

        // Use totalFee for fee limit check
        const finalAmountToCheck = totalFee || fee;

        // Validate
        if (!title || !description || !location || !fee || !duration) {
            return res.status(400).json({ error: 'All fields are required.' });
        }
        if (typeof fee !== 'number' || typeof duration !== 'number' || fee <= 0 || duration <= 0) {
            return res.status(400).json({ error: 'Invalid fee or duration.' });
        }
        if (finalAmountToCheck > 10000) {
            return res.status(400).json({ error: 'Fee cannot exceed R10,000.' });
        }
        if (!location.address || typeof location.lat !== 'number' || typeof location.lng !== 'number') {
            return res.status(400).json({ error: 'Invalid location data.' });
        }
        if (!['Pre-Paid', 'On the Spot'].includes(paymentMethod)) {
            return res.status(400).json({ error: 'Invalid payment method.' });
        }

        const sanitizedTitle = sanitizeString(title);
        const sanitizedDescription = sanitizeString(description);
        const sanitizedAddress = sanitizeString(location.address);

        let finalIsPaid = false;
        const appComm = Math.round((appCommission || (fee * 0.05)) * 100) / 100;
        const vat = vatRate || 0.15;
        const total = Math.round((totalFee || (fee * (1 + 0.05) * (1 + 0.15))) * 100) / 100;

        // CRITICAL: Financial transaction logic
        if (paymentMethod === 'Pre-Paid') {
            const userRef = db.collection('users').doc(uid);

            await db.runTransaction(async (transaction) => {
                const userDoc = await transaction.get(userRef);
                if (!userDoc.exists) throw new Error('User not found.');

                // If the client says it's already paid, we assume the verification happened 
                // in a separate step (like the Yoco return handler). 
                // In this case, we trust the client ONLY because the server-side verify-checkout 
                // already added the funds to the wallet. We still deduct it here to fulfill the task.

                const currentBalance = userDoc.data().balance || 0;
                // Rounding to avoid floating point issues during comparison
                const roundedBalance = Math.round(currentBalance * 100) / 100;
                const roundedTotal = Math.round(total * 100) / 100;

                if (roundedBalance < roundedTotal) {
                    throw new Error(`Insufficient balance. You need R${roundedTotal.toFixed(2)} but have R${roundedBalance.toFixed(2)}.`);
                }

                // Deduct balance immediately upon task creation for Pre-Paid
                transaction.update(userRef, { balance: Math.max(0, Math.round((currentBalance - total) * 100) / 100) });
                finalIsPaid = true;
            });
        }

        const newTaskPayload = {
            title: sanitizedTitle,
            description: sanitizedDescription,
            location: {
                address: sanitizedAddress,
                lat: location.lat,
                lng: location.lng,
            },
            fee,
            appCommission: appComm,
            vatRate: vat,
            totalFee: total,
            duration,
            requesterId: uid,
            createdAt: Date.now(),
            status: 'Open',
            paymentMethod: paymentMethod,
            isPaid: finalIsPaid,
            marshalId: null,
            requesterRated: false,
            marshalRated: false,
        };

        const docRef = await db.collection('tasks').add(newTaskPayload);

        // Log the action
        await db.collection('audit_log').add({
            action: 'task_created',
            userId: uid,
            taskId: docRef.id,
            timestamp: Date.now(),
            details: { title: sanitizedTitle, fee, paymentMethod },
        });

        res.status(201).json({ ...newTaskPayload, id: docRef.id });

    } catch (error) {
        console.error('Error creating task:', error);
        if (error.message && (error.message.includes('Insufficient balance') || error.message.includes('User not found'))) {
            return res.status(400).json({ error: error.message });
        }
        res.status(500).json({ error: error.message || 'Internal server error.' });
    }
});


// Accept a task (Protected; marshal must be verified)
app.post('/api/tasks/:taskId/accept', authenticate, async (req, res) => {
    const { taskId } = req.params;
    const { uid } = req.user;
    const taskRef = db.collection('tasks').doc(taskId);
    const userRef = db.collection('users').doc(uid);

    try {
        await db.runTransaction(async (transaction) => {
            const taskDoc = await transaction.get(taskRef);
            if (!taskDoc.exists) throw new Error('Task not found.');

            const userDoc = await transaction.get(userRef);
            if (!userDoc.exists || userDoc.data().role !== 'marshal') {
                throw new Error('Only marshals can accept tasks.');
            }

            // Check verification status
            const userData = userDoc.data();
            if (userData.verificationStatus !== 'verified') {
                throw new Error('Your account must be verified before accepting tasks. Please wait for admin approval.');
            }

            const taskData = taskDoc.data();
            if (taskData.status !== 'Open') {
                throw new Error('This task is no longer available.');
            }

            // Prevent self-assignment
            if (taskData.requesterId === uid) {
                throw new Error('You cannot accept your own task.');
            }

            transaction.update(taskRef, {
                status: 'In Progress',
                marshalId: uid,
            });
        });

        // Notify the requester that their task was accepted
        const taskDoc = await taskRef.get();
        const taskData = taskDoc.data();
        if (taskData.requesterId) {
            sendPushNotification(
                taskData.requesterId,
                'Task Accepted! 🚀',
                `A Marshal has accepted your task: "${taskData.title}".`,
                { taskId, type: 'task_accepted' }
            );
        }

        // Audit log
        await db.collection('audit_log').add({
            action: 'task_accepted',
            userId: uid,
            taskId,
            timestamp: Date.now(),
        });

        res.status(200).json({ success: true, message: 'Task accepted.' });
    } catch (error) {
        console.error(`Error accepting task ${taskId}:`, error);
        res.status(400).json({ error: error.message || 'Could not accept task.' });
    }
});

// Complete a task (Protected; assigned marshal only)
app.post('/api/tasks/:taskId/complete', authenticate, async (req, res) => {
    const { taskId } = req.params;
    const { uid } = req.user;
    const taskRef = db.collection('tasks').doc(taskId);

    try {
        await db.runTransaction(async (transaction) => {
            const taskDoc = await transaction.get(taskRef);
            if (!taskDoc.exists) throw new Error('Task not found.');

            const taskData = taskDoc.data();

            if (taskData.marshalId !== uid) {
                throw new Error('Only the assigned marshal can complete this task.');
            }
            if (taskData.status !== 'In Progress') {
                throw new Error("Task is not in progress.");
            }

            // Completion requires the QR hand-over to have been verified first.
            if (taskData.handoverVerified !== true) {
                throw new Error('Scan the requester’s hand-over QR code before completing this task.');
            }

            // Payment logic for Pre-Paid tasks
            if (taskData.paymentMethod === 'Pre-Paid') {
                const marshalRef = db.collection('users').doc(taskData.marshalId);
                const marshalDoc = await transaction.get(marshalRef);

                if (!marshalDoc.exists) {
                    throw new Error('Marshal account not found.');
                }

                // If isPaid is NOT true, it means there was a system error during creation 
                // (e.g. Firestore fallback was used in an older version of the app).
                if (taskData.isPaid !== true) {
                    const requesterRef = db.collection('users').doc(taskData.requesterId);
                    const requesterDoc = await transaction.get(requesterRef);

                    if (requesterDoc.exists) {
                        const totalDeductionVal = taskData.totalFee || (taskData.fee * 1.05 * 1.15);
                        const currentBalance = requesterDoc.data().balance || 0;

                        if (currentBalance >= totalDeductionVal) {
                            // Try to recover the funds from the requester now
                            console.log(`Recovering funds (R${totalDeductionVal}) for Pre-Paid task ${taskId} from requester ${taskData.requesterId}`);
                            transaction.update(requesterRef, { balance: Math.round((currentBalance - totalDeductionVal) * 100) / 100 });
                        } else {
                            // If they have no money, we log a critical error but we STILL want to pay the marshal.
                            // The system takes the loss due to the historical creation bug.
                            console.error(`CRITICAL DATA INCONSISTENCY: Pre-Paid task ${taskId} is unpaid and requester ${taskData.requesterId} has insufficient funds (Balance: R${currentBalance}). System loss incurred to pay marshal.`);
                        }
                    }
                }

                const marshalPayout = taskData.fee;
                transaction.update(marshalRef, { balance: (marshalDoc.data().balance || 0) + marshalPayout });
            }

            transaction.update(taskRef, { status: 'Completed' });
        });

        // Notify the requester that their task was completed
        const taskDoc = await taskRef.get();
        const taskData = taskDoc.data();
        if (taskData.requesterId) {
            sendPushNotification(
                taskData.requesterId,
                'Task Completed! ✅',
                `Your task "${taskData.title}" has been completed by the Marshal.`,
                { taskId, type: 'task_completed' }
            );
        }

        // Audit
        await db.collection('audit_log').add({
            action: 'task_completed',
            userId: uid,
            taskId,
            timestamp: Date.now(),
        });

        res.status(200).json({ success: true, message: 'Task completed and payment processed.' });

    } catch (error) {
        console.error(`Error completing task ${taskId}:`, error);
        res.status(400).json({ error: error.message || 'Could not complete task.' });
    }
});

// Delete a task (Protected; requester only, only if still Open)
app.delete('/api/tasks/:taskId', authenticate, async (req, res) => {
    const { taskId } = req.params;
    const { uid } = req.user;

    try {
        const taskRef = db.collection('tasks').doc(taskId);
        const taskDoc = await taskRef.get();

        if (!taskDoc.exists) {
            return res.status(404).json({ error: 'Task not found.' });
        }

        const taskData = taskDoc.data();
        if (taskData.requesterId !== uid) {
            return res.status(403).json({ error: 'Only the task creator can delete this task.' });
        }
        if (taskData.status !== 'Open') {
            return res.status(400).json({ error: 'Can only delete tasks that are still open.' });
        }

        await taskRef.delete();

        await db.collection('audit_log').add({
            action: 'task_deleted',
            userId: uid,
            taskId,
            timestamp: Date.now(),
        });

        res.status(200).json({ success: true, message: 'Task deleted.' });
    } catch (error) {
        console.error(`Error deleting task ${taskId}:`, error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Add a rating (Protected)
app.post('/api/tasks/:taskId/rate', authenticate, async (req, res) => {
    const { taskId } = req.params;
    const { uid } = req.user;
    const { ratedUserId, rating, comment } = req.body;

    try {
        if (!ratedUserId || !rating || typeof rating !== 'number' || rating < 1 || rating > 5) {
            return res.status(400).json({ error: 'Invalid rating. Must be 1-5.' });
        }

        const taskRef = db.collection('tasks').doc(taskId);
        const taskDoc = await taskRef.get();

        if (!taskDoc.exists) return res.status(404).json({ error: 'Task not found.' });

        const taskData = taskDoc.data();
        if (taskData.status !== 'Completed') {
            return res.status(400).json({ error: 'Can only rate completed tasks.' });
        }

        // Verify the rater is involved in the task
        if (uid !== taskData.requesterId && uid !== taskData.marshalId) {
            return res.status(403).json({ error: 'Not authorized to rate this task.' });
        }

        // Check duplicate ratings
        const isRequester = uid === taskData.requesterId;
        if (isRequester && taskData.requesterRated) {
            return res.status(400).json({ error: 'You have already rated this task.' });
        }
        if (!isRequester && taskData.marshalRated) {
            return res.status(400).json({ error: 'You have already rated this task.' });
        }

        // Save rating
        const ratingData = {
            taskId,
            ratedUserId,
            ratedByUserId: uid,
            rating,
            comment: comment ? sanitizeString(comment) : '',
            createdAt: Date.now(),
        };

        await db.collection('ratings').add(ratingData);

        // Update task rated flag
        await taskRef.update({
            [isRequester ? 'requesterRated' : 'marshalRated']: true,
        });

        // Update rated user's average
        const ratedUserRef = db.collection('users').doc(ratedUserId);
        const ratedUserDoc = await ratedUserRef.get();
        if (ratedUserDoc.exists) {
            const userData = ratedUserDoc.data();
            const currentCount = userData.ratingCount || 0;
            const currentAvg = userData.averageRating || 0;
            const newCount = currentCount + 1;
            const newAvg = ((currentAvg * currentCount) + rating) / newCount;

            await ratedUserRef.update({
                averageRating: Math.round(newAvg * 100) / 100,
                ratingCount: newCount,
            });
        }

        res.status(201).json({ success: true, message: 'Rating submitted.' });

    } catch (error) {
        console.error(`Error rating task ${taskId}:`, error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});


// === ADMIN ROUTES === //

// Get all marshals (Admin only)
app.get('/api/admin/marshals', authenticate, requireAdmin, async (req, res) => {
    try {
        const snapshot = await db.collection('users').where('role', '==', 'marshal').get();
        const marshals = snapshot.docs.map(doc => {
            const data = doc.data();
            return {
                id: doc.id,
                name: data.name,
                surname: data.surname,
                email: data.email,
                cellphone: data.cellphone,
                idNumber: data.idNumber ? '***' + data.idNumber.slice(-4) : 'N/A', // Mask sensitive data
                verificationStatus: data.verificationStatus || 'pending',
                verifiedAt: data.verifiedAt,
                averageRating: data.averageRating,
                ratingCount: data.ratingCount,
                balance: data.balance,
            };
        });
        res.json({ marshals });
    } catch (error) {
        console.error('Error fetching marshals:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});

// Verify/Reject a user (Admin only) - supports both marshals and requesters
const verifyUserHandler = async (req, res) => {
    try {
        const { userId, status } = req.body;

        if (!userId || !['verified', 'rejected', 'pending'].includes(status)) {
            return res.status(400).json({ error: 'Invalid userId or status.' });
        }

        const userRef = db.collection('users').doc(userId);
        const userDoc = await userRef.get();

        if (!userDoc.exists) {
            return res.status(404).json({ error: 'User not found.' });
        }

        const updateData = {
            verificationStatus: status,
            verifiedAt: status === 'verified' ? Date.now() : null,
        };

        await userRef.update(updateData);

        // Audit log
        await db.collection('audit_log').add({
            action: `user_verification_${status}`,
            adminId: req.user.uid,
            targetUserId: userId,
            timestamp: Date.now(),
        });

        res.status(200).json({ success: true, message: `User ${status} successfully.` });
    } catch (error) {
        console.error('Error verifying user:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
};

app.post('/api/admin/verify-user', authenticate, requireAdmin, verifyUserHandler);

// Alias routes for backward compatibility with frontend calls
app.post('/api/admin/verify-marshal', authenticate, requireAdmin, verifyUserHandler);
app.post('/api/admin/verify-requester', authenticate, requireAdmin, verifyUserHandler);

// Get audit log (Admin only)
app.get('/api/admin/audit-log', authenticate, requireAdmin, async (req, res) => {
    try {
        const limit = Math.min(parseInt(req.query.limit) || 50, 200);
        const snapshot = await db.collection('audit_log')
            .orderBy('timestamp', 'desc')
            .limit(limit)
            .get();

        const logs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        res.json({ logs });
    } catch (error) {
        console.error('Error fetching audit log:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});


// === PAYMENT ROUTES === //

const YOCO_SECRET_KEY = process.env.YOCO_SECRET_KEY;
const PAYPAL_CLIENT_ID = process.env.PAYPAL_CLIENT_ID;
const PAYPAL_CLIENT_SECRET = process.env.PAYPAL_CLIENT_SECRET;

// Stricter rate limit for payment operations
const paymentLimiter = rateLimit({
    windowMs: 60 * 60 * 1000, // 1 hour
    max: 10,
    message: { error: 'Too many payment attempts. Please wait an hour.' },
});

// 1. YOCO Payment Integration (New API)
app.post('/api/payments/yoco/create-checkout', authenticate, paymentLimiter, async (req, res) => {
    try {
        const { amountInCents, currency = 'ZAR', successUrl, cancelUrl } = req.body;
        const { uid } = req.user;

        if (!amountInCents || amountInCents < 100) {
            return res.status(400).json({ error: 'Missing or invalid amount. Minimum R1.00 (100 cents) required.' });
        }

        if (!Number.isInteger(amountInCents) || amountInCents > 1000000) {
            return res.status(400).json({ error: 'Invalid amount. Maximum top-up is R10,000.' });
        }

        // Diagnostic: Check if secret key looks valid (internal log)
        const secretKey = (process.env.YOCO_SECRET_KEY || '').trim();
        if (!secretKey || secretKey.length < 10) {
            console.error('CRITICAL: YOCO_SECRET_KEY is missing or too short.');
            return res.status(500).json({ error: 'Payment gateway configuration error.' });
        }

        const payload = {
            amount: amountInCents,
            currency,
            successUrl: successUrl || 'https://profilegenius.fun/#/payment?yoco_success=true',
            cancelUrl: cancelUrl || 'https://profilegenius.fun/#/payment',
            metadata: { userId: uid }
        };

        console.log(`Initiating Yoco Checkout: ${amountInCents} ${currency} for user ${uid}`);

        const response = await axios.post('https://payments.yoco.com/api/checkouts',
            payload,
            {
                headers: {
                    'Authorization': `Bearer ${secretKey}`,
                    'Content-Type': 'application/json'
                },
                timeout: 10000 // 10s timeout
            }
        );

        if (response.data && response.data.redirectUrl) {
            return res.json({
                success: true,
                redirectUrl: response.data.redirectUrl,
                checkoutId: response.data.id
            });
        } else {
            console.error('Yoco Unexpected Response:', response.data);
            return res.status(400).json({ error: 'Failed to create Yoco checkout.', details: response.data });
        }
    } catch (error) {
        const status = error.response?.status || 500;
        const errorData = error.response?.data;

        console.error(`Yoco API Error (${status}):`, errorData || error.message);

        // Extract the best message possible
        const errorMessage = errorData?.displayMessage || errorData?.message || 'Payment gateway error.';

        res.status(status).json({
            error: errorMessage,
            details: errorData,
            code: errorData?.errorCode || null
        });
    }
});

app.post('/api/payments/yoco/verify-checkout', authenticate, async (req, res) => {
    try {
        const { checkoutId } = req.body;
        const { uid } = req.user;

        if (!checkoutId) {
            return res.status(400).json({ error: 'Missing checkout ID.' });
        }

        // Verify the checkout status with Yoco
        const response = await axios.get(`https://payments.yoco.com/api/checkouts/${checkoutId}`, {
            headers: {
                'Authorization': `Bearer ${YOCO_SECRET_KEY}`
            }
        });

        const checkoutData = response.data;

        // The checkout must belong to the caller — otherwise anyone who sees a
        // checkout ID could credit their own wallet with someone else's payment.
        if (!checkoutData.metadata || checkoutData.metadata.userId !== uid) {
            return res.status(403).json({ error: 'This payment does not belong to your account.' });
        }

        if (checkoutData.status === 'paid' || checkoutData.status === 'completed' || checkoutData.status === 'successful') {
            // Check if already processed
            const auditSnapshot = await db.collection('audit_log')
                .where('yocoId', '==', checkoutId)
                .where('action', '==', 'payment_yoco_success')
                .get();

            if (!auditSnapshot.empty) {
                return res.json({ success: true, message: 'Payment already processed.' });
            }

            const amountInRands = checkoutData.amount / 100;
            const userRef = db.collection('users').doc(uid);

            await db.runTransaction(async (transaction) => {
                const doc = await transaction.get(userRef);
                const currentBalance = doc.data().balance || 0;
                transaction.update(userRef, { balance: currentBalance + amountInRands });
            });

            // Log completion
            await db.collection('audit_log').add({
                action: 'payment_yoco_success',
                userId: uid,
                amount: amountInRands,
                timestamp: Date.now(),
                yocoId: checkoutId
            });

            return res.json({ success: true, balanceUpdate: amountInRands });
        } else {
            return res.status(400).json({ error: 'Yoco payment not successful or pending.', status: checkoutData.status });
        }
    } catch (error) {
        console.error('Yoco Verify Error:', error.response?.data || error.message);
        res.status(500).json({ error: 'Failed to verify payment.' });
    }
});

// 2. PAYPAL Payment Integration
const PAYPAL_MODE = (process.env.PAYPAL_MODE || 'live').toLowerCase();
const PAYPAL_API = PAYPAL_MODE === 'sandbox' ? 'https://api-m.sandbox.paypal.com' : 'https://api-m.paypal.com';

async function getPayPalAccessToken() {
    if (!PAYPAL_CLIENT_ID || !PAYPAL_CLIENT_SECRET) {
        throw new Error('PayPal credentials are not configured on the server.');
    }
    const auth = Buffer.from(`${PAYPAL_CLIENT_ID}:${PAYPAL_CLIENT_SECRET}`).toString('base64');
    const response = await axios.post(`${PAYPAL_API}/v1/oauth2/token`, 'grant_type=client_credentials', {
        headers: {
            'Authorization': `Basic ${auth}`,
            'Content-Type': 'application/x-www-form-urlencoded'
        }
    });
    return response.data.access_token;
}

app.post('/api/payments/paypal/create-order', authenticate, paymentLimiter, async (req, res) => {
    try {
        const { amount, currency = 'ZAR' } = req.body;
        const { uid } = req.user;

        const value = Number(amount);
        if (!Number.isFinite(value) || value < 10 || value > 10000) {
            return res.status(400).json({ error: 'Invalid amount. Minimum R10 and maximum R10,000 per top-up.' });
        }

        const accessToken = await getPayPalAccessToken();

        const response = await axios.post(`${PAYPAL_API}/v2/checkout/orders`, {
            intent: 'CAPTURE',
            purchase_units: [{
                // custom_id lets the capture step prove the order belongs to this user
                custom_id: uid,
                description: 'Queue Marshal wallet top-up',
                amount: {
                    currency_code: currency,
                    value: value.toFixed(2)
                }
            }]
        }, {
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': 'application/json'
            }
        });

        res.json(response.data);
    } catch (error) {
        console.error('PayPal Create Error:', error.response?.data || error.message);
        res.status(500).json({ error: 'Could not create PayPal order.' });
    }
});

app.post('/api/payments/paypal/capture-order', authenticate, async (req, res) => {
    try {
        const { orderId } = req.body;
        const { uid } = req.user;

        if (!orderId) {
            return res.status(400).json({ error: 'Missing PayPal order id.' });
        }

        const accessToken = await getPayPalAccessToken();

        const response = await axios.post(`${PAYPAL_API}/v2/checkout/orders/${orderId}/capture`, {}, {
            headers: {
                'Authorization': `Bearer ${accessToken}`,
                'Content-Type': 'application/json'
            }
        });

        const order = response.data;

        // Only credit the user who created the order.
        const customId = order.purchase_units?.[0]?.custom_id;
        if (customId !== uid) {
            return res.status(403).json({ error: 'This payment does not belong to your account.' });
        }

        if (order.status === 'COMPLETED') {
            const amount = parseFloat(order.purchase_units[0].payments.captures[0].amount.value);
            const currency = order.purchase_units[0].payments.captures[0].amount.currency_code;

            // Guard against double-crediting the same PayPal order.
            const existing = await db.collection('audit_log')
                .where('paypalId', '==', order.id)
                .where('action', '==', 'payment_paypal_success')
                .get();
            if (!existing.empty) {
                return res.json({ success: true, message: 'Payment already processed.' });
            }

            const userRef = db.collection('users').doc(uid);
            await db.runTransaction(async (transaction) => {
                const doc = await transaction.get(userRef);
                const currentBalance = doc.data().balance || 0;
                transaction.update(userRef, { balance: currentBalance + amount });
            });

            await db.collection('audit_log').add({
                action: 'payment_paypal_success',
                userId: uid,
                amount,
                currency,
                timestamp: Date.now(),
                paypalId: order.id
            });

            return res.json({ success: true, balanceUpdate: amount });
        }

        res.status(400).json({ error: 'PayPal capture failed.' });
    } catch (error) {
        console.error('PayPal Capture Error:', error.response?.data || error.message);
        res.status(500).json({ error: 'Could not capture PayPal order.' });
    }
});

// 3. WITHDRAWAL Integration
const WITHDRAWAL_THRESHOLD = process.env.MIN_WITHDRAWAL_THRESHOLD || 100;

app.post('/api/payments/withdraw', authenticate, async (req, res) => {
    try {
        const { uid } = req.user;
        const userRef = db.collection('users').doc(uid);
        const userDoc = await userRef.get();

        if (!userDoc.exists) {
            return res.status(404).json({ error: 'User not found.' });
        }

        const userData = userDoc.data();

        // 1. Check if user is a marshal
        if (userData.role !== 'marshal') {
            return res.status(403).json({ error: 'Only Marshals can request withdrawals.' });
        }

        // 2. Check banking details
        if (!userData.bankName || !userData.accountNumber) {
            return res.status(400).json({ error: 'Banking details missing. Please update your profile with bank name and account number.' });
        }

        // 3. Check balance threshold
        const balance = userData.balance || 0;
        if (balance < WITHDRAWAL_THRESHOLD) {
            return res.status(400).json({ error: `Minimum withdrawal threshold is R${WITHDRAWAL_THRESHOLD}. Your current balance is R${balance.toFixed(2)}.` });
        }

        // 4. Process withdrawal (Clear balance)
        const amountToWithdraw = balance;

        await db.runTransaction(async (transaction) => {
            transaction.update(userRef, { balance: 0 });
        });

        // 5. Send email to admin
        const adminEmail = ADMIN_EMAIL;
        const subject = `Withdrawal Request: R${amountToWithdraw.toFixed(2)} - ${userData.name} ${userData.surname}`;
        const emailText = `
            New Withdrawal Request:
            -----------------------
            Marshal: ${userData.name} ${userData.surname}
            Email: ${userData.email}
            Amount: R${amountToWithdraw.toFixed(2)}
            
            Banking Details:
            Bank: ${userData.bankName}
            Account Number: ${userData.accountNumber}
            
            Please process this withdrawal and update the records.
        `;
        const emailHtml = `
            <h3>New Withdrawal Request</h3>
            <p><strong>Marshal:</strong> ${userData.name} ${userData.surname}</p>
            <p><strong>Email:</strong> ${userData.email}</p>
            <p><strong>Amount:</strong> R${amountToWithdraw.toFixed(2)}</p>
            <hr />
            <h4>Banking Details:</h4>
            <p><strong>Bank:</strong> ${userData.bankName}</p>
            <p><strong>Account Number:</strong> ${userData.accountNumber}</p>
            <p><em>Please process this withdrawal and update the records manually.</em></p>
        `;

        await sendEmail(adminEmail, subject, emailText, emailHtml);

        // 6. Log completion
        await db.collection('audit_log').add({
            action: 'withdrawal_request',
            userId: uid,
            amount: amountToWithdraw,
            timestamp: Date.now(),
            details: {
                bankName: userData.bankName,
                accountNumber: userData.accountNumber
            }
        });

        res.json({ success: true, message: `Withdrawal request for R${amountToWithdraw.toFixed(2)} submitted successfully.`, amount: amountToWithdraw });

    } catch (error) {
        console.error('Withdrawal Error:', error.message);
        res.status(500).json({ error: 'Failed to process withdrawal request.' });
    }
});


// === ENCRYPTION ENDPOINTS (for sensitive user data) === //


// Encrect sensitive user data on registration (Heavy operation, rate limit)
app.post('/api/secure/encrypt-user-data', authenticate, authLimiter, async (req, res) => {
    try {
        const { idNumber, bankAccount } = req.body;
        const encryptedData = {};

        if (idNumber) {
            encryptedData.idNumberEncrypted = encrypt(idNumber);
            encryptedData.idNumberHash = hashSensitiveData(idNumber);
        }
        if (bankAccount) {
            encryptedData.bankAccountEncrypted = encrypt(bankAccount);
        }

        // Store encrypted data in the user's document
        await db.collection('users').doc(req.user.uid).update(encryptedData);

        res.json({ success: true, message: 'Sensitive data encrypted and stored.' });
    } catch (error) {
        console.error('Error encrypting user data:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});


// --- NOTIFICATION ROUTES --- //

// Endpoint for client to trigger a chat notification
app.post('/api/notifications/chat', authenticate, rateLimit({ windowMs: 1 * 60 * 1000, max: 20 }), async (req, res) => {
    try {
        const { taskId, recipientId, messageSnippet } = req.body;
        const senderName = req.user.name || 'User';

        if (!taskId || !recipientId || !messageSnippet) {
            return res.status(400).json({ error: 'Missing required fields for chat notification.' });
        }

        const taskDoc = await db.collection('tasks').doc(taskId).get();
        const taskTitle = taskDoc.exists ? taskDoc.data().title : 'Task Chat';

        await sendPushNotification(
            recipientId,
            `New message from ${senderName}`,
            `[${taskTitle}] ${messageSnippet}`,
            { taskId, type: 'chat_message' }
        );

        res.json({ success: true });
    } catch (error) {
        console.error('Error sending chat notification route:', error);
        res.status(500).json({ error: 'Internal server error.' });
    }
});


// --- Error Handler ---
app.use((err, req, res, next) => {
    console.error('Unhandled error:', err);
    res.status(500).json({ error: 'An unexpected error occurred.' });
});

// --- AI proxy: provider keys live only on the server (never in client apps) ---
const AI_PROVIDERS = {
    openai: { base: 'https://api.openai.com', keyEnv: 'OPENAI_API_KEY', auth: 'bearer' },
    xai: { base: 'https://api.x.ai', keyEnv: 'XAI_API_KEY', auth: 'bearer' },
    deepseek: { base: 'https://api.deepseek.com', keyEnv: 'DEEPSEEK_API_KEY', auth: 'bearer' },
    gemini: { base: 'https://generativelanguage.googleapis.com', keyEnv: 'GEMINI_API_KEY', auth: 'query' }
};

// Keys can be provided as env vars or stored in Firestore (config/ai_keys),
// which is server-only and never exposed to client apps.
const aiKeyCache = { data: null, at: 0 };
async function getProviderKey(provider) {
    // The server-only Firestore store wins so a rotated key can be updated
    // without touching the hosting dashboard. Env vars remain the fallback.
    if (!aiKeyCache.data || Date.now() - aiKeyCache.at > 5 * 60 * 1000) {
        try {
            const snap = await db.collection('config').doc('ai_keys').get();
            aiKeyCache.data = snap.exists ? snap.data() : {};
            aiKeyCache.at = Date.now();
        } catch (error) {
            console.error('AI key lookup failed:', error.message);
            aiKeyCache.data = {};
            aiKeyCache.at = Date.now();
        }
    }
    const name = provider.keyEnv.replace(/_API_KEY$/, '').toLowerCase();
    const stored = aiKeyCache.data ? aiKeyCache.data[name] : null;
    return stored || process.env[provider.keyEnv] || null;
}

const aiLimiter = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    message: { error: 'Too many AI requests. Slow down and try again shortly.' },
    standardHeaders: true,
    legacyHeaders: false,
    skip: (req) => req.method === 'OPTIONS',
});

app.all('/api/ai/:provider/*', aiLimiter, async (req, res) => {
    const provider = AI_PROVIDERS[req.params.provider];
    if (!provider) {
        return res.status(404).json({ error: 'Unknown AI provider.' });
    }

    const key = await getProviderKey(provider);
    if (!key) {
        return res.status(503).json({ error: 'AI provider is not configured yet.' });
    }

    const tail = String(req.params[0] || '').replace(/^\/+/, '');
    // Only OpenAPI-style paths are allowed through this proxy.
    if (!/^(v1|v1beta|v1alpha)\//.test(tail)) {
        return res.status(400).json({ error: 'Unsupported AI path.' });
    }

    const target = new URL(`${provider.base}/${tail}`);
    for (const [k, v] of Object.entries(req.query || {})) {
        if (k.toLowerCase() === 'key') continue; // never accept a client-supplied key
        target.searchParams.set(k, String(v));
    }
    if (provider.auth === 'query') {
        target.searchParams.set('key', key);
    }

    const headers = { 'Content-Type': 'application/json' };
    if (provider.auth === 'bearer') {
        headers.Authorization = `Bearer ${key}`;
    }

    try {
        const upstream = await fetch(target, {
            method: req.method,
            headers,
            body: ['GET', 'HEAD'].includes(req.method) ? undefined : JSON.stringify(req.body ?? {}),
        });

        res.status(upstream.status);
        res.set('Content-Type', upstream.headers.get('content-type') || 'application/json');
        res.set('Cache-Control', 'no-store');

        if (upstream.body && (upstream.headers.get('content-type') || '').includes('text/event-stream')) {
            const { Readable } = require('stream');
            Readable.fromWeb(upstream.body).pipe(res);
        } else {
            const buffer = Buffer.from(await upstream.arrayBuffer());
            res.send(buffer);
        }
    } catch (error) {
        console.error('AI proxy error:', error.message);
        res.status(502).json({ error: 'AI provider request failed.' });
    }
});

// --- 404 Handler ---
app.use((req, res) => {
    res.status(404).json({ error: 'Not found.' });
});


// --- Server Startup ---
app.listen(PORT, () => {
    console.log(`Queue-Marshal Server v2.0 running on http://localhost:${PORT}`);
    console.log(`CORS allowed origins: ${allowedOrigins.join(', ')}`);
});