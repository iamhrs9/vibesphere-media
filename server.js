try {
    require('dotenv').config();
} catch (e) {
    console.warn("⚠️ dotenv module not found. Falling back to system environment variables.");
}

if (!process.env.JWT_SECRET) {
    throw new Error("FATAL ERROR: JWT_SECRET is not defined in environment variables.");
}

if (!process.env.ADMIN_PASSWORD) {
    throw new Error("FATAL ERROR: ADMIN_PASSWORD is not defined in environment variables.");
}

const express = require('express');
const cookieParser = require('cookie-parser');
const jwt = require('jsonwebtoken');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const cors = require('cors');
const Razorpay = require('razorpay');
const crypto = require('crypto');
const mongoose = require('mongoose');
const cron = require('node-cron');
const UAParser = require('ua-parser-js');
const { OAuth2Client } = require('google-auth-library');
const GOOGLE_CLIENT_ID = "877277700036-mk598mhkp55jdqmtcdi3k8tks1dhi045.apps.googleusercontent.com";
const googleClient = new OAuth2Client(GOOGLE_CLIENT_ID);
const nodemailer = require('nodemailer');
const PDFDocument = require('pdfkit');
const QRCode = require('qrcode');
const zlib = require('zlib');
const fs = require('fs');
const bcrypt = require('bcryptjs'); // Using bcryptjs for compatibility
const multer = require('multer');
const cloudinary = require('cloudinary').v2;
const whatsappApi = require('./utils/whatsappApi');
let puppeteerLib = null;
try {
    puppeteerLib = require('puppeteer');
} catch (e) {
    try {
        puppeteerLib = require('puppeteer-core');
    } catch (innerError) {
        puppeteerLib = null;
    }
}

// ==========================================
// ☁️ CLOUD UPLOAD CONFIG (ImgBB + Cloudinary)
// ==========================================
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } }); // 10MB max

// Cloudinary Config (For PDFs)
cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET
});

// ImgBB Upload Helper (For Images — with timeout and clean error reporting)
async function uploadToImgBB(base64Image) {
    const apiKey = process.env.IMGBB_API_KEY;
    if (!apiKey) throw new Error('IMGBB_API_KEY missing in .env');

    // Remove data:image/xxx;base64, prefix if present
    const cleanBase64 = String(base64Image || '').replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');

    const formData = new URLSearchParams();
    formData.append('key', apiKey);
    formData.append('image', cleanBase64);

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
        const response = await fetch('https://api.imgbb.com/1/upload', {
            method: 'POST',
            body: formData,
            signal: ctrl.signal
        });
        const data = await response.json().catch(() => ({}));
        if (response.ok && data?.success && data?.data?.display_url) {
            return data.data.display_url;
        }
        const errMsg = data?.error?.message || data?.status_txt || `HTTP ${response.status}`;
        throw new Error(`ImgBB upload failed (${errMsg})`);
    } finally {
        clearTimeout(timer);
    }
}

function hasCloudinaryConfig() {
    return Boolean(
        process.env.CLOUDINARY_CLOUD_NAME &&
        process.env.CLOUDINARY_API_KEY &&
        process.env.CLOUDINARY_API_SECRET
    );
}

// Unified Image Upload Helper (Cloudinary primary — reliable for all formats; ImgBB fallback)
async function uploadImageToCloudOrImgBB(fileBuffer, originalName, mimeType, { folder = 'vibesphere-blogs' } = {}) {
    const errors = [];

    if (hasCloudinaryConfig()) {
        try {
            const url = await uploadToCloudinary(fileBuffer, originalName, mimeType, {
                folder,
                preserveTransparentLogo: false
            });
            if (url) return url;
        } catch (cloudErr) {
            errors.push(`Cloudinary: ${cloudErr.message}`);
            console.warn(`⚠️ Cloudinary upload failed (${folder}), trying ImgBB fallback:`, cloudErr.message);
        }
    }

    if (process.env.IMGBB_API_KEY) {
        try {
            const imgbbUrl = await uploadToImgBB(fileBuffer.toString('base64'));
            if (imgbbUrl) return imgbbUrl;
        } catch (imgbbErr) {
            errors.push(imgbbErr.message);
            console.warn('⚠️ ImgBB fallback upload failed:', imgbbErr.message);
        }
    }

    throw new Error(errors.length ? errors.join(' | ') : 'No image upload provider is configured or available');
}

// Blog Cover Image Upload Helper (delegates cleanly to unified Cloudinary -> ImgBB uploader)
async function uploadBlogCoverImage(fileBuffer, originalName, mimeType) {
    return uploadImageToCloudOrImgBB(fileBuffer, originalName, mimeType, { folder: 'vibesphere-blogs' });
}

// Cloudinary Upload Helper (Supports transparent PNG/SVG logos, all standard photos, PDFs, and audio)
async function uploadToCloudinary(fileBuffer, originalName, mimeType, { folder = 'vibesphere-chat', preserveTransparentLogo = false } = {}) {
    return new Promise((resolve, reject) => {
        const isImage = (mimeType && mimeType.startsWith('image/')) || /\.(png|jpe?g|gif|svg|webp|heic|avif|bmp)$/i.test(originalName || '');
        const safeBaseName = String(originalName || 'upload')
            .replace(/\.[^/.]+$/, '')
            .replace(/[^a-zA-Z0-9_-]/g, '_')
            .slice(0, 60) || 'upload';

        const options = {
            folder,
            public_id: `${Date.now()}_${safeBaseName}`
        };

        if (isImage) {
            options.resource_type = 'image';
            if (preserveTransparentLogo) {
                options.format = 'png';
                options.allowed_formats = ['png', 'svg', 'webp'];
                options.allowedFormats = ['png', 'svg', 'webp'];
                options.transformation = [{ background: 'transparent' }];
            }
        } else {
            options.resource_type = 'raw';
        }

        const stream = cloudinary.uploader.upload_stream(
            options,
            (error, result) => {
                if (error) reject(error);
                else resolve(result.secure_url);
            }
        );
        stream.end(fileBuffer);
    });
}
const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
// 🟢 FIX: Live Server ke liye Socket CORS open kar diya
const io = require('socket.io')(server, {
    cors: {
        origin: "*", // Yeh live server pe block hone se rokega
        methods: ["GET", "POST"],
        credentials: true
    },
    maxHttpBufferSize: 1e8 // 🟢 NAYA FIX: 100 MB tak ki photo allow karega!

});

// 🟢 THE SOCKET.IO ENGINE (Live Dashboard Bouncer)
io.on('connection', (socket) => {
    // Jab koi client dashboard kholega
    socket.on('join_room', async (email) => {
        socket.join(email);
        let role = 'Client';
        if (email === 'Admin') {
            role = 'Admin';
        } else {
            try {
                const isStaff = await mongoose.model('Staff').findOne({ email }).select('_id').lean();
                if (isStaff) role = 'Staff';
            } catch (err) {
                // Fallback to Client
            }
        }
        console.log(`🟢 ${role} Live: ${email}`);
    });

    // 🟢 TEAM CHAT ROOM JOIN HANDLER
    socket.on('join_team_room', () => {
        socket.join('admin_team_room');
        console.log(`🟢 Socket joined admin_team_room: ${socket.id}`);
    });

    socket.on('join_admin_room', () => {
        socket.join('admin_room');
        console.log(`🟢 Socket joined admin_room: ${socket.id}`);
    });

    // 🎧 LIVE SUPPORT CHAT SOCKET HANDLERS
    socket.on('join_support_room', async ({ ticketId, email, name, role }) => {
        socket.join(`support_ticket_${ticketId}`);
        try {
            const ticket = await Ticket.findById(ticketId);
            if (role === 'Admin' || !email) {
                if (ticket && ticket.isLiveChat) {
                    io.to(`support_ticket_${ticketId}`).emit('support_agent_joined', { agentName: 'Admin Support', agentEmail: 'admin@vibesphere.in' });
                }
                console.log(`💬 Agent joined chat via join_support_room: support_ticket_${ticketId}`);
            } else {
                io.to('Admin').emit('support_client_waiting', { ticketId, email, name });
                console.log(`💬 Client ${name} (${email}) waiting/joining live chat: support_ticket_${ticketId}`);
            }
        } catch (err) {
            console.error("Error in join_support_room socket handler:", err);
        }
    });

    socket.on('support_agent_join', async ({ ticketId, agentEmail, agentName }) => {
        socket.join(`support_ticket_${ticketId}`);
        try {
            const ticket = await Ticket.findById(ticketId);
            if (ticket && ticket.isLiveChat) {
                io.to(`support_ticket_${ticketId}`).emit('support_agent_joined', { agentName, agentEmail });
            }
            console.log(`💬 Agent ${agentName} joined chat: support_ticket_${ticketId}`);
        } catch (err) {
            console.error("Error in support_agent_join socket handler:", err);
        }
    });

    socket.on('support_send_msg', async ({ ticketId, text, sender }) => {
        try {
            const ticket = await Ticket.findById(ticketId);
            const createdAt = new Date();
            if (ticket) {
                ticket.replies.push({ sender, text, message: text, createdAt, date: createdAt });
                ticket.status = 'Pending';
                await ticket.save();
            }
            socket.broadcast.to(`support_ticket_${ticketId}`).emit('support_receive_msg', { sender, text, ticketId: String(ticketId), createdAt });
        } catch (err) {
            console.error("Error saving support chat message:", err);
        }
    });

    socket.on('support_close_chat', async ({ ticketId, userType }) => {
        try {
            const ticket = await Ticket.findById(ticketId);
            if (ticket) {
                ticket.chatActive = false;
                if (ticket.isLiveChat) {
                    const msg = `*Live chat session ended. Ticket remains open for processing.*`;
                    ticket.replies.push({
                        sender: 'System',
                        text: msg,
                        message: msg,
                        createdAt: new Date(),
                        date: new Date()
                    });
                }
                await ticket.save();
            }
            if (ticket && ticket.isLiveChat) {
                io.to(`support_ticket_${ticketId}`).emit('support_chat_terminated', { ticketId, userType: userType || 'System' });
                io.to(`support_ticket_${ticketId}`).emit('support_chat_closed');
            }
        } catch (err) {
            console.error("Error in support_close_chat:", err);
        }
    });

    // 🟢 CHAT MESSAGE ENGINE (TEAM CHAT)
    socket.on('team_send_msg', async (data) => {
        try {
            const settings = await AppSettings.findOne();
            if (settings && settings.isChatBlocked && data.role !== 'Admin') {
                return socket.emit('team_chat_error', "Admin has blocked the team chat.");
            }

            if (data.role !== 'Admin') {
                const staff = await Staff.findOne({ email: data.senderEmail });
                if (staff && staff.isMuted) {
                    return socket.emit('team_chat_error', "You have been muted by Admin.");
                }
            }

            const newMessage = new Chat({
                senderName: data.senderName,
                senderEmail: data.senderEmail,
                role: data.role,
                message: data.message,
                fileUrl: data.fileUrl || '',
                fileType: data.fileType || '',
                fileName: data.fileName || '',
                profilePhoto: data.profilePhoto || '',
                replyTo: data.replyTo ? {
                    messageId: data.replyTo.messageId || null,
                    senderName: data.replyTo.senderName || '',
                    previewText: data.replyTo.previewText || ''
                } : undefined
            });
            await newMessage.save();

            io.to('admin_team_room').emit('team_receive_msg', newMessage); // Restrict to admin_team_room
        } catch (e) {
            console.error("Chat Socket Error:", e);
        }
    });
});
const PORT = process.env.PORT || 3000;
const rateLimit = require('express-rate-limit'); // 
const corsOptions = {
    origin: function (origin, callback) {
        // Allow any origin (same-origin, mobile apps, cross-origin browsers).
        // Must be a function (not `true`) when credentials: true is set,
        // otherwise browsers reject the preflight.
        callback(null, true);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With'],
    optionsSuccessStatus: 200 // Avoid 204 which some browsers mishandle
};
// Apply CORS globally (handles all regular requests)
app.use(cors(corsOptions));
// Explicitly handle OPTIONS preflight for EVERY route using the SAME config
// This is required so browsers get Access-Control-Allow-Credentials: true on preflight
app.options('*', cors(corsOptions));
app.use(cookieParser());

// Lightweight built-in Gzip compression for faster HTML / CSS / JS / JSON delivery
app.use((req, res, next) => {
    const acceptEnc = String(req.headers['accept-encoding'] || '');
    if (!/\bgzip\b/i.test(acceptEnc) || req.path.startsWith('/api/download-')) {
        return next();
    }
    const origSend = res.send.bind(res);
    const origJson = res.json.bind(res);
    const shouldCompressType = (ct) => /text\/|javascript|json|xml|svg/i.test(String(ct || ''));

    const sendCompressed = (body, isJson) => {
        if (res.headersSent || res.getHeader('Content-Encoding')) {
            return isJson ? origJson(body) : origSend(body);
        }
        const payload = isJson ? JSON.stringify(body) : body;
        const buf = Buffer.isBuffer(payload) ? payload : (typeof payload === 'string' ? Buffer.from(payload, 'utf8') : null);
        if (!buf || buf.length < 1024) {
            if (isJson && !res.getHeader('Content-Type')) {
                res.setHeader('Content-Type', 'application/json; charset=utf-8');
            }
            return origSend(payload);
        }
        if (isJson && !res.getHeader('Content-Type')) {
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
        }
        const ct = res.getHeader('Content-Type');
        if (ct && !shouldCompressType(ct)) {
            return origSend(body);
        }
        zlib.gzip(buf, (err, zipped) => {
            if (err || !zipped || zipped.length >= buf.length) {
                return origSend(buf);
            }
            res.setHeader('Content-Encoding', 'gzip');
            res.setHeader('Vary', 'Accept-Encoding');
            res.setHeader('Content-Length', zipped.length);
            res.end(zipped);
        });
    };

    res.json = (body) => sendCompressed(body, true);
    res.send = (body) => {
        if (typeof body === 'object' && body !== null && !Buffer.isBuffer(body)) {
            return sendCompressed(body, true);
        }
        return sendCompressed(body, false);
    };
    next();
});

function isDummyPhoneNumber(phoneStr) {
    if (!phoneStr) return true;
    const clean = String(phoneStr).replace(/\D/g, '');
    if (clean.length < 10) return true;
    const last10 = clean.slice(-10);
    if (/^(\d)\1{9}$/.test(last10)) return true; // 9999999999, 0000000000, 1111111111, etc.
    if (last10 === '1234567890' || last10 === '0123456789' || last10 === '9876543210') return true;
    return false;
}

// ==========================================
// 🛡️ AUTHENTICATION MIDDLEWARE
// ==========================================
async function checkAuth(req, res, next) {
    const token = req.cookies?.token;
    if (!token) return res.status(401).json({ error: "Access Denied. Please login." });

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // If the token belongs to an Admin, pass through immediately (they don't exist in the User DB)
        if (['Admin', 'SuperAdmin', 'SubAdmin'].includes(decoded.role)) {
            req.user = {
                role: decoded.role,
                adminId: decoded.adminId,
                name: decoded.name,
                email: decoded.email,
                permissions: decoded.permissions || {}
            };
            return next();
        }

        // Find user and attach to request for regular clients
        const user = await User.findOne({ email: decoded.email }).select('-password');
        if (!user) return res.status(401).json({ error: "User session not found." });

        if (user.isBanned) return res.status(403).json({ error: "Account restricted." });

        req.user = user;
        next();
    } catch (err) {
        res.status(401).json({ error: "Invalid or expired session" });
    }
}

async function checkAdmin(req, res, next) {
    if (!req.user || !['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
        return res.status(403).json({ success: false, message: 'Access Denied: Admins only.' });
    }
    next();
}

async function checkSuperAdmin(req, res, next) {
    // Treat legacy 'Admin' as 'SuperAdmin' until tokens expire
    if (!req.user || !['Admin', 'SuperAdmin'].includes(req.user.role)) {
        return res.status(403).json({ success: false, message: 'Access Denied: Super Admin only.' });
    }
    next();
}

function requirePermission(perm) {
    return (req, res, next) => {
        if (!req.user) return res.status(403).json({ success: false, message: 'Access Denied.' });
        if (req.user.role === 'SuperAdmin' || req.user.role === 'Admin') return next();
        if (req.user.role === 'SubAdmin' && req.user.permissions && req.user.permissions[perm]) return next();
        return res.status(403).json({ success: false, message: `Access Denied: Requires '${perm}' permission.` });
    };
}

app.use('/api/admin/*', checkAuth, checkAdmin);

// ==========================================
// 🛡️ API-LEVEL RBAC PERMISSION GATES
// ==========================================
app.use('/api/admin/staff*', requirePermission('staff'));
app.use('/api/admin/leaves*', requirePermission('staff'));
app.use('/api/admin/attendance*', requirePermission('staff'));
app.use('/api/admin/payout-requests*', requirePermission('staff'));
app.use('/api/admin/document-approvals*', requirePermission('staff'));
app.use('/api/admin/bounty-tasks*', requirePermission('staff'));
app.use('/api/admin/notices*', requirePermission('staff'));
app.use('/api/admin/finance*', requirePermission('finance'));
app.use('/api/admin/gateways*', requirePermission('finance'));
app.use('/api/admin/expenses*', requirePermission('finance'));
app.use('/api/admin/orders*', requirePermission('orders'));
app.use('/api/admin/packages*', requirePermission('commerce'));
app.use('/api/admin/services*', requirePermission('commerce'));
app.use('/api/admin/coupons*', requirePermission('commerce'));
app.use('/api/admin/smm*', requirePermission('smm'));
app.use('/api/admin/refills*', requirePermission('smm'));
app.use('/api/admin/reviews*', requirePermission('content'));
app.use('/api/admin/blogs*', requirePermission('content'));
app.use('/api/admin/resources*', requirePermission('content'));
app.use('/api/admin/handovers*', requirePermission('content'));
app.use('/api/admin/clients*', requirePermission('clients'));
app.use('/api/admin/tickets*', requirePermission('helpdesk'));
app.use('/api/admin/staff-tickets*', requirePermission('helpdesk'));
app.use('/api/admin/meetings*', requirePermission('clients'));

async function optionalAuth(req, _res, next) {
    const token = req.cookies?.token;
    req.user = null;

    if (!token) return next();

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        // Keep admin payload lightweight for optional context use.
        if (['Admin', 'SuperAdmin', 'SubAdmin'].includes(decoded.role)) {
            req.user = {
                role: decoded.role,
                adminId: decoded.adminId,
                name: decoded.name,
                permissions: decoded.permissions || {}
            };
            return next();
        }

        const user = await User.findOne({ email: decoded.email }).select('-password').lean();
        if (user && !user.isBanned) {
            req.user = user;
        }
    } catch (_err) {
        // For optional auth flows, ignore invalid/expired tokens and continue as guest.
        req.user = null;
    }

    next();
}

async function checkStaffSession(req, res, next) {
    const authHeader = String(req.headers.authorization || '');
    const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const token = bearerToken || req.cookies?.token;

    if (!token) {
        return res.status(401).json({ success: false, message: 'No active staff session.' });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);

        if (decoded.role !== 'Staff') {
            return res.status(403).json({ success: false, message: 'Staff access required.' });
        }

        const staff = await Staff.findOne({ email: decoded.email }).select('-password');

        if (!staff) {
            return res.status(401).json({ success: false, message: 'Staff session not found.' });
        }

        req.staff = staff;
        next();
    } catch (err) {
        res.status(401).json({ success: false, message: 'Invalid or expired staff session.' });
    }
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatINR(value) {
    return new Intl.NumberFormat('en-IN', {
        style: 'currency',
        currency: 'INR',
        maximumFractionDigits: 2
    }).format(Number(value || 0));
}

function formatHoursMinutesFromMs(ms) {
    const safeMs = Math.max(0, Number(ms || 0));
    const totalMinutes = Math.floor(safeMs / 60000);
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return `${hours}h ${minutes}m`;
}

function resolveMonthYear(monthInput, yearInput) {
    const nowIST = getISTNow();
    const month = Math.min(12, Math.max(1, Number(monthInput) || (nowIST.getMonth() + 1)));
    const year = Number(yearInput) || nowIST.getFullYear();
    return { month, year };
}

function buildMonthRegex(month, year) {
    const prefix = `${year}-${String(month).padStart(2, '0')}`;
    return new RegExp(`^${prefix}`);
}

function getMonthLabel(month, year) {
    return new Date(year, month - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}

async function launchHtmlPdfBrowser() {
    if (!puppeteerLib) {
        throw new Error('Puppeteer not installed. Add "puppeteer" (or "puppeteer-core") to dependencies.');
    }

    const executablePath = process.env.PUPPETEER_EXECUTABLE_PATH
        || process.env.CHROME_BIN
        || process.env.GOOGLE_CHROME_BIN;

    const launchOptions = {
        headless: process.env.PUPPETEER_HEADLESS === 'false' ? false : true,
        ignoreHTTPSErrors: true,
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            '--no-zygote',
            '--single-process'
        ]
    };

    if (executablePath) {
        launchOptions.executablePath = executablePath;
    }

    return puppeteerLib.launch(launchOptions);
}

async function renderHtmlToPdfBuffer(html, pdfOptions = {}) {
    let browser;
    try {
        browser = await launchHtmlPdfBrowser();
        const page = await browser.newPage();
        await page.setViewport({ width: 1240, height: 1754, deviceScaleFactor: 1 });
        await page.setContent(html, { waitUntil: 'domcontentloaded', timeout: 60000 });
        await page.evaluate(async () => {
            if (document.fonts?.ready) {
                try {
                    await document.fonts.ready;
                } catch (_) { }
            }
        });
        await page.emulateMediaType('screen');

        return await page.pdf({
            format: 'A4',
            printBackground: true,
            margin: { top: '16mm', right: '14mm', bottom: '16mm', left: '14mm' },
            ...pdfOptions
        });
    } finally {
        if (browser) {
            try {
                await browser.close();
            } catch (closeErr) {
                console.error('Failed to close Puppeteer browser:', closeErr.message);
            }
        }
    }
}

function parseTokenFromRequest(req) {
    const token = req.cookies?.token;
    if (!token) return null;
    try {
        return jwt.verify(token, process.env.JWT_SECRET);
    } catch (e) {
        return null;
    }
}

function calculateMonthAttendanceSummary(attendanceList) {
    let presentDays = 0;
    let absentDays = 0;
    let leaveDays = 0;
    let totalWorkingMs = 0;
    let totalBreakMs = 0;

    for (const rec of attendanceList) {
        const status = rec.status || 'Present';
        if (status === 'Absent') absentDays += 1;
        else if (status === 'Leave') leaveDays += 1;
        else presentDays += 1;

        const metrics = calculateAttendanceMetrics(rec, new Date());
        totalWorkingMs += rec.checkOutTime ? Number(rec.totalWorkingMs || 0) : metrics.netWorkingMs;
        totalBreakMs += metrics.totalBreakMs;
    }

    return { presentDays, absentDays, leaveDays, totalWorkingMs, totalBreakMs };
}

async function getMonthlyAttendanceRecords(staffEmail, month, year) {
    const monthRegex = buildMonthRegex(month, year);
    return Attendance.find({
        staffEmail,
        dateString: { $regex: monthRegex }
    }).sort({ dateString: 1 }).lean();
}

function toAttendanceReportRows(records) {
    return records.map((rec) => {
        const metrics = calculateAttendanceMetrics(rec, new Date());
        const netMs = rec.checkOutTime ? Number(rec.totalWorkingMs || 0) : metrics.netWorkingMs;

        return {
            date: rec.dateString || '-',
            checkIn: rec.checkInTime ? new Date(rec.checkInTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '-',
            checkOut: rec.checkOutTime ? new Date(rec.checkOutTime).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : '-',
            breakTime: formatHoursMinutesFromMs(metrics.totalBreakMs),
            workTime: formatHoursMinutesFromMs(netMs),
            status: rec.status || 'Present'
        };
    });
}

const DOC_TYPE_MAP = {
    attendance: 'AttendanceReport',
    attendancereport: 'AttendanceReport',
    payslip: 'Payslip'
};

const BRAND_LOGO_PATH = path.join(__dirname, 'logo.png');
const BRAND_SIGNATURE_PATH = path.join(__dirname, 'signature.png');

function normalizeDocumentType(input) {
    const key = String(input || '').toLowerCase().replace(/[^a-z]/g, '');
    return DOC_TYPE_MAP[key] || null;
}

function monthRegexString(month, year) {
    return `^${year}-${String(month).padStart(2, '0')}`;
}

function escapeRegex(value = '') {
    return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function parsePositiveInt(value, fallback) {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function normalizeStaffRoleInput(value) {
    const rawRoles = Array.isArray(value) ? value : String(value || '').split(',');
    const uniqueRoles = [];

    rawRoles.forEach((role) => {
        const cleaned = String(role || '').trim().replace(/\s+/g, ' ');
        if (!cleaned) return;
        if (uniqueRoles.some((existing) => existing.toLowerCase() === cleaned.toLowerCase())) return;
        uniqueRoles.push(cleaned);
    });

    return uniqueRoles.join(', ') || 'Staff';
}

function parseOrderDateValue(value) {
    if (!value) return null;
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed;
}

async function getMonthlyApprovedCommissionSummary(staffEmail, month, year) {
    const normalizedEmail = String(staffEmail || '').trim().toLowerCase();
    const [orders, bountyTasks] = await Promise.all([
        Order.find({
            assignedStaff: normalizedEmail,
            workStatus: 'Completed',
            commissionValue: { $gt: 0 }
        })
            .select('orderId customerName package date commissionValue')
            .lean(),
        StaffBountyTask.find({
            assignedStaffEmail: normalizedEmail,
            status: 'Approved',
            bountyAmount: { $gt: 0 }
        })
            .select('_id title approvedAt updatedAt createdAt bountyAmount')
            .lean()
    ]);

    const orderRows = orders.map((order) => {
        const orderDate = parseOrderDateValue(order.date);
        if (!orderDate) return null;
        if (orderDate.getMonth() + 1 !== month || orderDate.getFullYear() !== year) return null;

        return {
            orderId: order.orderId || 'NA',
            clientName: order.customerName || 'Client',
            packageName: order.package || 'Task',
            date: orderDate,
            commission: Number(order.commissionValue || 0)
        };
    }).filter(Boolean);

    const bountyRows = bountyTasks.map((task) => {
        const approvedDate = parseOrderDateValue(task.approvedAt || task.updatedAt || task.createdAt);
        if (!approvedDate) return null;
        if (approvedDate.getMonth() + 1 !== month || approvedDate.getFullYear() !== year) return null;

        return {
            orderId: `BT-${String(task._id || '').slice(-6).toUpperCase() || 'TASK'}`,
            clientName: 'Internal Task Bounty',
            packageName: task.title || 'Bounty Task',
            date: approvedDate,
            commission: Number(task.bountyAmount || 0)
        };
    }).filter(Boolean);

    const rows = [...orderRows, ...bountyRows].sort((a, b) => a.date - b.date);

    return {
        rows: rows.map((row) => ({
            ...row,
            dateLabel: row.date.toLocaleDateString('en-IN')
        })),
        approvedTaskCount: rows.length,
        totalCommission: rows.reduce((sum, row) => sum + Number(row.commission || 0), 0)
    };
}

async function getDocumentApprovalStatus(staffEmail, documentType, month, year) {
    const doc = await DocumentApproval.findOne({ staffEmail, documentType, month, year }).lean();
    return doc?.approvalStatus || 'Unverified';
}

async function createAttendanceReportPdf(staff, month, year, approvalStatusOverride) {
    const records = await getMonthlyAttendanceRecords(staff.email, month, year);
    const summary = calculateMonthAttendanceSummary(records);
    const rows = toAttendanceReportRows(records);
    const monthLabel = getMonthLabel(month, year);
    const approvalStatus = approvalStatusOverride ?? await getDocumentApprovalStatus(staff.email, 'AttendanceReport', month, year);
    const generatedAt = new Date().toLocaleString('en-IN');
    const html = buildAttendanceReportHtml({ staff, monthLabel, summary, rows, generatedAt, approvalStatus });
    const pdfBuffer = await renderHtmlToPdfBuffer(html);

    return {
        pdfBuffer,
        fileName: `Attendance_Report_${staff.empId || 'STAFF'}_${year}-${String(month).padStart(2, '0')}.pdf`
    };
}

async function createPayslipPdf(staff, month, year, options = {}) {
    const [records, payoutData] = await Promise.all([
        getMonthlyAttendanceRecords(staff.email, month, year),
        getMonthlyApprovedCommissionSummary(staff.email, month, year)
    ]);
    const summary = calculateMonthAttendanceSummary(records);

    const monthLabel = getMonthLabel(month, year);
    const approvalStatus = options.approvalStatus ?? await getDocumentApprovalStatus(staff.email, 'Payslip', month, year);
    const generatedAt = new Date().toLocaleString('en-IN');
    const html = buildPayslipHtml({ staff, monthLabel, summary, payoutData, generatedAt, approvalStatus });
    const pdfBuffer = await renderHtmlToPdfBuffer(html);

    return {
        pdfBuffer,
        fileName: `Payslip_${staff.empId || 'STAFF'}_${year}-${String(month).padStart(2, '0')}.pdf`
    };
}

function safeDrawImage(doc, imagePath, x, y, options = {}) {
    try {
        if (fs.existsSync(imagePath)) {
            doc.image(imagePath, x, y, options);
            return true;
        }
    } catch (e) {
        console.error(`Image draw failed (${imagePath}):`, e.message);
    }
    return false;
}

function drawDocumentHeader(doc, title, monthLabel, staff) {
    doc.rect(0, 0, 595, 120).fill('#f8fafc');
    const hasLogo = safeDrawImage(doc, BRAND_LOGO_PATH, 40, 26, { width: 140 });

    if (!hasLogo) {
        doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(20).text('VibeSphere Media', 40, 40);
    }

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(20).text(title, 320, 28, { width: 235, align: 'right' });
    doc.fillColor('#475569').font('Helvetica').fontSize(10)
        .text(`Period: ${monthLabel}`, 320, 58, { width: 235, align: 'right' })
        .text(`Generated: ${new Date().toLocaleString('en-IN')}`, 320, 72, { width: 235, align: 'right' });

    doc.moveTo(40, 118).lineTo(555, 118).lineWidth(1).strokeColor('#e2e8f0').stroke();

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11)
        .text(`Name: ${staff.name || '-'}`, 40, 132)
        .text(`Employee ID: ${staff.empId || '-'}`, 40, 148)
        .text(`Email: ${staff.email || '-'}`, 40, 164);
}

function drawApprovalSignatureBlock(doc, approvalStatus) {
    const y = 730;
    const approved = approvalStatus === 'Approved';

    if (approved) {
        doc.roundedRect(40, y - 22, 115, 22, 6).fill('#dcfce7');
        doc.fillColor('#166534').font('Helvetica-Bold').fontSize(10).text('VERIFIED ✓', 52, y - 16);
    } else {
        doc.roundedRect(40, y - 22, 130, 22, 6).fill('#fee2e2');
        doc.fillColor('#b91c1c').font('Helvetica-Bold').fontSize(10).text('NOT VERIFIED', 52, y - 16);
    }

    if (approved) {
        const drawn = safeDrawImage(doc, BRAND_SIGNATURE_PATH, 400, y - 45, { width: 130 });
        if (!drawn) {
            doc.fillColor('#166534').font('Helvetica-Bold').fontSize(11).text('Harsh Panwar', 410, y - 12);
        }
    }

    doc.strokeColor('#94a3b8').moveTo(380, y).lineTo(540, y).lineWidth(1).stroke();
    doc.fillColor('#334155').font('Helvetica').fontSize(9)
        .text('Authorized Signatory', 380, y + 5, { width: 160, align: 'center' })
        .text('VibeSphere Media', 380, y + 18, { width: 160, align: 'center' });
}

function streamAttendanceReportPdf(res, payload) {
    const { staff, monthLabel, summary, rows, fileName, approvalStatus } = payload;
    const doc = new PDFDocument({ margin: 40, size: 'A4' });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
    doc.pipe(res);

    drawDocumentHeader(doc, 'Attendance Report', monthLabel, staff);

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11);
    doc.text(`Present Days: ${summary.presentDays}`, 40, 194);
    doc.text(`Absent Days: ${summary.absentDays}`, 180, 194);
    doc.text(`Leave Days: ${summary.leaveDays}`, 320, 194);
    doc.text(`Net Work: ${formatHoursMinutesFromMs(summary.totalWorkingMs)}`, 430, 194, { width: 125, align: 'right' });

    const startY = 225;
    const cols = [40, 125, 195, 265, 335, 410, 485];
    doc.rect(40, startY, 515, 22).fill('#0f172a');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9)
        .text('Date', cols[0] + 6, startY + 7)
        .text('Check-In', cols[1] + 6, startY + 7)
        .text('Check-Out', cols[2] + 6, startY + 7)
        .text('Break', cols[3] + 6, startY + 7)
        .text('Net Work', cols[4] + 6, startY + 7)
        .text('Status', cols[5] + 6, startY + 7);

    let y = startY + 22;
    const lines = rows.length ? rows : [{ date: '-', checkIn: '-', checkOut: '-', breakTime: '-', workTime: '-', status: 'No Data' }];
    lines.forEach((row, idx) => {
        if (y > 680) return;
        if (idx % 2 === 0) doc.rect(40, y, 515, 21).fill('#f8fafc');
        doc.fillColor('#0f172a').font('Helvetica').fontSize(9)
            .text(row.date, cols[0] + 6, y + 6)
            .text(row.checkIn, cols[1] + 6, y + 6)
            .text(row.checkOut, cols[2] + 6, y + 6)
            .text(row.breakTime, cols[3] + 6, y + 6)
            .text(row.workTime, cols[4] + 6, y + 6)
            .text(row.status, cols[5] + 6, y + 6);
        y += 21;
    });

    drawApprovalSignatureBlock(doc, approvalStatus);
    doc.end();
}

function streamPayslipPdf(res, payload) {
    const { staff, monthLabel, summary, payoutData, fileName, approvalStatus } = payload;
    const doc = new PDFDocument({ margin: 40, size: 'A4' });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
    doc.pipe(res);

    drawDocumentHeader(doc, 'Task Payout Slip', monthLabel, staff);

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11)
        .text(`Present: ${summary.presentDays}`, 40, 194)
        .text(`Absent: ${summary.absentDays}`, 160, 194)
        .text(`Leave: ${summary.leaveDays}`, 260, 194)
        .text(`Net Work: ${formatHoursMinutesFromMs(summary.totalWorkingMs)}`, 380, 194, { width: 175, align: 'right' });

    doc.rect(40, 225, 515, 22).fill('#0f172a');
    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(10)
        .text('Date', 48, 232)
        .text('Ref ID', 128, 232)
        .text('Context', 220, 232)
        .text('Task', 360, 232)
        .text('Payout', 470, 232, { width: 75, align: 'right' });

    const lines = payoutData.rows.length ? payoutData.rows : [{
        dateLabel: '-',
        orderId: '-',
        clientName: 'No approved task payouts for this month',
        packageName: '-',
        commission: 0
    }];

    let y = 247;
    lines.forEach((item, idx) => {
        if (y > 640) return;
        if (idx % 2 === 0) doc.rect(40, y, 515, 22).fill('#f8fafc');
        doc.fillColor('#0f172a').font('Helvetica').fontSize(9)
            .text(item.dateLabel, 48, y + 7, { width: 70 })
            .text(item.orderId, 128, y + 7, { width: 82 })
            .text(item.clientName, 220, y + 7, { width: 130 })
            .text(item.packageName, 360, y + 7, { width: 95 })
            .text(formatINR(item.commission), 470, y + 7, { width: 75, align: 'right' });
        y += 22;
    });

    doc.roundedRect(40, 670, 245, 58, 8).fill('#eef2ff');
    doc.roundedRect(310, 670, 245, 58, 8).fill('#dcfce7');
    doc.fillColor('#3730a3').font('Helvetica-Bold').fontSize(10).text('Approved Items', 52, 686)
        .fontSize(16).text(String(payoutData.approvedTaskCount || 0), 52, 702);
    doc.fillColor('#166534').font('Helvetica-Bold').fontSize(10).text('Total Approved Payout', 322, 686)
        .fontSize(16).text(formatINR(payoutData.totalCommission || 0), 322, 702);

    drawApprovalSignatureBlock(doc, approvalStatus);
    doc.end();
}

function buildPdfShellStyles() {
    return `
        <style>
            :root {
                --ink: #0f172a;
                --muted: #475569;
                --line: #dbe3ee;
                --sheet: #ffffff;
                --brand: #0f766e;
                --brand-soft: #ecfeff;
                --accent: #0369a1;
                --danger: #b91c1c;
                --ok: #166534;
            }
            * { box-sizing: border-box; }
            body {
                margin: 0;
                font-family: "Segoe UI", "Avenir Next", "Helvetica Neue", Arial, sans-serif;
                color: var(--ink);
                background: radial-gradient(circle at top right, #d1fae5, #f8fafc 35%, #f1f5f9);
            }
            .page {
                background: var(--sheet);
                border: 1px solid var(--line);
                border-radius: 14px;
                overflow: hidden;
                position: relative;
            }
            .watermark {
                position: absolute;
                right: -20px;
                top: 42%;
                transform: rotate(-90deg);
                font-size: 36px;
                letter-spacing: 6px;
                color: rgba(15, 23, 42, 0.06);
                font-weight: 700;
            }
            .head {
                padding: 20px 24px;
                background: linear-gradient(120deg, #0f172a, #0f766e);
                color: #fff;
                display: flex;
                justify-content: space-between;
                gap: 12px;
                align-items: flex-start;
            }
            .company {
                max-width: 62%;
            }
            .company h1 {
                margin: 0;
                font-size: 22px;
                letter-spacing: 0.3px;
            }
            .company p, .meta p {
                margin: 4px 0;
                font-size: 12px;
                opacity: 0.95;
                line-height: 1.45;
            }
            .meta {
                text-align: right;
            }
            .title {
                padding: 16px 24px 10px;
            }
            .title h2 {
                margin: 0;
                color: var(--ink);
                font-size: 20px;
                letter-spacing: 0.2px;
            }
            .title .subtitle {
                margin-top: 5px;
                font-size: 12px;
                color: var(--muted);
            }
            .grid {
                display: grid;
                grid-template-columns: repeat(4, minmax(0, 1fr));
                gap: 10px;
                padding: 0 24px 14px;
            }
            .card {
                border: 1px solid var(--line);
                border-radius: 10px;
                background: #fff;
                padding: 10px 12px;
            }
            .card .label {
                color: var(--muted);
                font-size: 11px;
                margin-bottom: 5px;
            }
            .card .value {
                font-size: 16px;
                font-weight: 700;
            }
            .section {
                padding: 0 24px 16px;
            }
            table {
                width: 100%;
                border-collapse: collapse;
                font-size: 11px;
                border: 1px solid var(--line);
                border-radius: 10px;
                overflow: hidden;
            }
            thead th {
                text-align: left;
                padding: 10px;
                font-weight: 700;
                color: #fff;
                background: linear-gradient(120deg, #0f172a, #155e75);
            }
            tbody td {
                padding: 8px 10px;
                border-top: 1px solid #edf2f7;
            }
            tbody tr:nth-child(even) { background: #f8fafc; }
            .pill {
                display: inline-block;
                border-radius: 999px;
                padding: 3px 8px;
                font-weight: 700;
                font-size: 10px;
            }
            .p-present { background: #dcfce7; color: var(--ok); }
            .p-absent { background: #fee2e2; color: var(--danger); }
            .p-leave { background: #e0e7ff; color: #3730a3; }
            .foot {
                margin: 10px 24px 20px;
                border-top: 1px dashed var(--line);
                padding-top: 10px;
                display: flex;
                justify-content: space-between;
                align-items: flex-end;
                gap: 10px;
            }
            .foot .note {
                color: var(--muted);
                font-size: 11px;
                line-height: 1.45;
                max-width: 68%;
            }
            .sign {
                text-align: right;
                min-width: 180px;
            }
            .sign .line {
                margin-top: 28px;
                border-top: 1px solid #94a3b8;
                width: 180px;
                margin-left: auto;
                padding-top: 5px;
                font-size: 10px;
                color: #334155;
            }
        </style>
    `;
}

function getHtmlImageSrc(localFileName, envUrlKey) {
    try {
        const localPath = path.join(__dirname, localFileName);
        if (fs.existsSync(localPath)) {
            const base64 = fs.readFileSync(localPath).toString('base64');
            const extension = path.extname(localPath).toLowerCase();
            const mimeType = extension === '.jpg' || extension === '.jpeg'
                ? 'image/jpeg'
                : extension === '.webp'
                    ? 'image/webp'
                    : extension === '.svg'
                        ? 'image/svg+xml'
                        : extension === '.gif'
                            ? 'image/gif'
                            : 'image/png';
            return `data:${mimeType};base64,${base64}`;
        }
    } catch (e) {
        console.error(`Asset read failed for ${localFileName}:`, e.message);
    }
    return process.env[envUrlKey] || '';
}

function getStaffVerificationUrl(empId, req) {
    if (!empId) {
        return '';
    }

    const requestBaseUrl = req
        ? `${req.headers['x-forwarded-proto'] || req.protocol || 'https'}://${req.get('host') || 'vibespheremedia.in'}`
        : '';

    const configuredBaseUrl =
        process.env.PUBLIC_BASE_URL ||
        process.env.SITE_URL ||
        process.env.APP_URL ||
        process.env.CLIENT_URL ||
        process.env.SERVER_URL ||
        requestBaseUrl ||
        'https://vibespheremedia.in';

    const normalizedBaseUrl = String(configuredBaseUrl)
        .replace(/\/api\/?$/, '')
        .replace(/\/$/, '');

    return `${normalizedBaseUrl}/verify-staff?id=${encodeURIComponent(String(empId).trim().toUpperCase())}`;
}

function getOnboardingIconSvg(iconName) {
    const iconMap = {
        dashboard: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="4.5" width="17" height="15" rx="3"></rect><path d="M9 4.5v15"></path><path d="M3.5 10.5H9"></path><path d="M13 9h4"></path><path d="M13 13h4"></path><path d="M13 17h3"></path></svg>',
        tasks: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6"></path><path d="M10 2.5h4a1.5 1.5 0 0 1 1.5 1.5v1H8.5V4A1.5 1.5 0 0 1 10 2.5Z"></path><path d="M7 5h10a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"></path><path d="m8.5 13 2.2 2.2L15.8 10"></path></svg>',
        attendance: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8"></circle><path d="M12 7.5v5l3 1.8"></path><path d="M9 2.8h6"></path></svg>',
        wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18a2 2 0 0 1 2 2v2.5H4v-2Z"></path><path d="M4 9.5h16v7A2.5 2.5 0 0 1 17.5 19h-11A2.5 2.5 0 0 1 4 16.5v-7Z"></path><path d="M16 13.5h2.5"></path></svg>',
        leave: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="5" width="16" height="15" rx="3"></rect><path d="M8 3.5v3"></path><path d="M16 3.5v3"></path><path d="M4 9.5h16"></path><path d="m9 14 1.8 1.8L15.5 11"></path></svg>',
        chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 16.5V6.8A2.8 2.8 0 0 1 7.8 4h8.4A2.8 2.8 0 0 1 19 6.8v5.4A2.8 2.8 0 0 1 16.2 15H9.7L5 19v-2.5Z"></path><path d="M8.5 8.5h7"></path><path d="M8.5 11.5h4.5"></path></svg>',
        support: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13a7 7 0 1 1 14 0"></path><path d="M5 13v3.2A1.8 1.8 0 0 0 6.8 18H8v-6H6.8A1.8 1.8 0 0 0 5 13Z"></path><path d="M19 13v3.2a1.8 1.8 0 0 1-1.8 1.8H16v-6h1.2A1.8 1.8 0 0 1 19 13Z"></path><path d="M12 20h2"></path></svg>',
        knowledge: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 5.5A2.5 2.5 0 0 1 7 3h11v15.5a2.5 2.5 0 0 0-2.5-2.5H4.5Z"></path><path d="M7 3v13a2.5 2.5 0 0 0-2.5 2.5"></path><path d="M10 7h5"></path><path d="M10 10.5h5"></path></svg>',
        briefcase: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3.5" y="6.5" width="17" height="12" rx="3"></rect><path d="M9 6V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1"></path><path d="M3.5 11.5h17"></path></svg>',
        shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3.5 18.5 6v5.6c0 4.2-2.7 7.8-6.5 8.9-3.8-1.1-6.5-4.7-6.5-8.9V6L12 3.5Z"></path><path d="m9.3 12.2 1.8 1.8 3.8-4.1"></path></svg>'
    };

    return iconMap[iconName] || iconMap.dashboard;
}

function buildOnboardingDocumentStyles() {
    return `
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <link rel="preconnect" href="https://fonts.googleapis.com">
        <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
        <link href="https://fonts.googleapis.com/css2?family=Lato:wght@400;700;900&family=Montserrat:wght@500;600;700;800&display=swap" rel="stylesheet">
        <style>
            @page { margin: 0; }
            :root {
                --navy: #16233B;
                --accent: #4E7BFF;
                --accent-soft: #EDF3FF;
                --paper: #FFFFFF;
                --paper-soft: #F8FBFF;
                --line: #DDE6F2;
                --text: #142033;
                --muted: #6D7788;
                --muted-deep: #425466;
            }
            * { box-sizing: border-box; }
            body {
                margin: 0;
                font-family: 'Lato', Arial, sans-serif;
                color: var(--text);
                background: linear-gradient(180deg, #E9F2FF 0%, #F5F9FF 34%, #FFFFFF 100%);
            }
            .doc-shell { padding: 22px; }
            .doc-card {
                position: relative;
                overflow: hidden;
                background: rgba(255, 255, 255, 0.96);
                border: 1px solid rgba(148, 163, 184, 0.18);
                border-radius: 30px;
                box-shadow: 0 24px 60px rgba(15, 23, 42, 0.12);
            }
            .doc-card::before {
                content: '';
                position: absolute;
                top: -70px;
                left: -70px;
                width: 230px;
                height: 230px;
                border-radius: 50%;
                background: radial-gradient(circle, rgba(78, 123, 255, 0.16) 0%, transparent 72%);
            }
            .doc-card::after {
                content: '';
                position: absolute;
                top: -80px;
                right: -70px;
                width: 230px;
                height: 230px;
                border-radius: 50%;
                background: radial-gradient(circle, rgba(22, 35, 59, 0.09) 0%, transparent 72%);
            }
            .doc-inner {
                position: relative;
                padding: 34px 36px 32px;
            }
            .doc-header {
                display: flex;
                justify-content: space-between;
                align-items: flex-start;
                gap: 24px;
                padding-bottom: 26px;
                border-bottom: 1px solid var(--line);
            }
            .brand-block {
                display: flex;
                align-items: center;
                gap: 16px;
                max-width: 64%;
            }
            .logo-frame {
                width: 72px;
                height: 72px;
                border-radius: 22px;
                background: linear-gradient(135deg, #16233B 0%, #4E7BFF 100%);
                display: flex;
                align-items: center;
                justify-content: center;
                box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.18);
                overflow: hidden;
                flex-shrink: 0;
            }
            .logo-frame img {
                width: 100%;
                height: 100%;
                object-fit: contain;
                padding: 10px;
            }
            .logo-fallback {
                color: #FFFFFF;
                font-family: 'Montserrat', Arial, sans-serif;
                font-size: 26px;
                font-weight: 800;
                letter-spacing: -1px;
            }
            .brand-title {
                margin: 0;
                font-family: 'Montserrat', Arial, sans-serif;
                font-size: 28px;
                font-weight: 800;
                color: var(--navy);
                letter-spacing: -0.03em;
            }
            .brand-subtitle {
                margin: 6px 0 0;
                font-size: 12px;
                font-weight: 700;
                letter-spacing: 0.18em;
                text-transform: uppercase;
                color: var(--muted);
            }
            .brand-meta {
                margin: 8px 0 0;
                font-size: 13px;
                line-height: 1.55;
                color: #64748B;
            }
            .doc-header-meta {
                min-width: 200px;
                text-align: right;
            }
            .doc-chip {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 8px;
                border: 1px solid rgba(78, 123, 255, 0.18);
                border-radius: 999px;
                padding: 8px 14px;
                font-size: 12px;
                font-weight: 700;
                color: var(--accent);
                background: var(--accent-soft);
            }
            .doc-header-label {
                margin-top: 14px;
                font-size: 12px;
                color: #64748B;
            }
            .doc-header-value {
                margin-top: 4px;
                font-size: 14px;
                font-weight: 700;
                color: var(--navy);
            }
            .doc-header-hint {
                margin-top: 6px;
                font-size: 12px;
                line-height: 1.55;
                color: #64748B;
            }
            .doc-title {
                margin: 28px 0 10px;
                font-family: 'Montserrat', Arial, sans-serif;
                font-size: 30px;
                line-height: 1.08;
                color: var(--navy);
                letter-spacing: -0.04em;
            }
            .doc-subtitle {
                margin: 0 0 24px;
                font-size: 14px;
                line-height: 1.72;
                color: #526071;
            }
            .doc-grid { display: grid; gap: 18px; }
            .two-col { grid-template-columns: 1.15fr 0.85fr; align-items: start; }
            .section-card {
                background: linear-gradient(180deg, #FFFFFF 0%, #F9FBFF 100%);
                border: 1px solid var(--line);
                border-radius: 24px;
                padding: 22px 24px;
                box-shadow: 0 10px 24px rgba(15, 23, 42, 0.05);
                break-inside: avoid;
            }
            .section-card h2 {
                margin: 0 0 12px;
                font-family: 'Montserrat', Arial, sans-serif;
                font-size: 18px;
                color: var(--navy);
                letter-spacing: -0.02em;
            }
            .section-card h3 {
                margin: 0 0 8px;
                font-family: 'Montserrat', Arial, sans-serif;
                font-size: 15px;
                color: var(--navy);
            }
            .section-card p {
                margin: 0 0 12px;
                font-size: 14px;
                line-height: 1.75;
                color: #334155;
            }
            .section-card ul {
                margin: 0;
                padding-left: 18px;
                color: #334155;
            }
            .section-card li {
                margin: 0 0 9px;
                font-size: 13px;
                line-height: 1.6;
            }
            .meta-grid {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 12px;
            }
            .meta-card {
                padding: 14px 16px;
                border-radius: 18px;
                background: #F8FAFC;
                border: 1px solid var(--line);
            }
            .meta-card .label {
                margin-bottom: 6px;
                font-size: 11px;
                font-weight: 700;
                letter-spacing: 0.12em;
                text-transform: uppercase;
                color: var(--muted);
            }
            .meta-card .value {
                font-size: 14px;
                font-weight: 700;
                line-height: 1.5;
                color: var(--navy);
                word-break: break-word;
            }
            .note-band {
                display: flex;
                align-items: flex-start;
                gap: 14px;
                padding: 18px 20px;
                margin: 0 0 20px;
                border-radius: 20px;
                background: linear-gradient(135deg, #EFF6FF 0%, #F8FAFC 100%);
                border: 1px solid #D7E6FF;
            }
            .note-band .icon-wrap {
                width: 42px;
                height: 42px;
                border-radius: 14px;
                display: flex;
                align-items: center;
                justify-content: center;
                flex-shrink: 0;
                background: #FFFFFF;
                color: var(--accent);
                box-shadow: 0 10px 18px rgba(78, 123, 255, 0.12);
            }
            .note-band .icon-wrap svg,
            .guide-icon svg { width: 22px; height: 22px; }
            .note-band strong {
                display: block;
                margin-bottom: 4px;
                font-family: 'Montserrat', Arial, sans-serif;
                font-size: 15px;
                color: var(--navy);
            }
            .note-band span {
                display: block;
                font-size: 13px;
                line-height: 1.65;
                color: #4B5563;
            }
            .id-card-showcase {
                position: relative;
                min-height: 292px;
                padding: 24px;
                border-radius: 28px;
                background: linear-gradient(145deg, #16233B 0%, #203759 42%, #4E7BFF 100%);
                color: #FFFFFF;
                overflow: hidden;
                box-shadow: 0 20px 38px rgba(15, 23, 42, 0.18);
                break-inside: avoid;
            }
            .id-card-showcase::before {
                content: '';
                position: absolute;
                right: -28px;
                bottom: -60px;
                width: 230px;
                height: 230px;
                border-radius: 50%;
                background: radial-gradient(circle, rgba(255, 255, 255, 0.16) 0%, transparent 72%);
            }
            .id-card-top {
                display: flex;
                justify-content: space-between;
                align-items: flex-start;
                gap: 12px;
                margin-bottom: 24px;
            }
            .id-brand {
                display: flex;
                align-items: center;
                gap: 12px;
            }
            .id-brand-mark {
                width: 44px;
                height: 44px;
                border-radius: 16px;
                display: flex;
                align-items: center;
                justify-content: center;
                background: rgba(255, 255, 255, 0.12);
                border: 1px solid rgba(255, 255, 255, 0.18);
                font-family: 'Montserrat', Arial, sans-serif;
                font-size: 16px;
                font-weight: 800;
            }
            .id-brand-copy .title {
                margin: 0;
                font-family: 'Montserrat', Arial, sans-serif;
                font-size: 18px;
                font-weight: 800;
                letter-spacing: -0.03em;
            }
            .id-brand-copy .sub {
                margin: 4px 0 0;
                font-size: 11px;
                letter-spacing: 0.18em;
                text-transform: uppercase;
                color: rgba(255, 255, 255, 0.72);
            }
            .id-pill {
                display: inline-flex;
                align-items: center;
                gap: 6px;
                padding: 8px 12px;
                border-radius: 999px;
                background: rgba(255, 255, 255, 0.12);
                border: 1px solid rgba(255, 255, 255, 0.16);
                font-size: 11px;
                font-weight: 700;
            }
            .id-card-main {
                display: flex;
                align-items: center;
                gap: 18px;
            }
            .id-avatar {
                width: 96px;
                height: 96px;
                border-radius: 50%;
                background: rgba(255, 255, 255, 0.12);
                border: 3px solid rgba(255, 255, 255, 0.18);
                display: flex;
                align-items: center;
                justify-content: center;
                overflow: hidden;
                flex-shrink: 0;
            }
            .id-avatar img {
                width: 100%;
                height: 100%;
                object-fit: cover;
            }
            .id-avatar span {
                font-family: 'Montserrat', Arial, sans-serif;
                font-size: 28px;
                font-weight: 800;
                letter-spacing: -1px;
            }
            .id-identity h3 {
                margin: 0 0 4px;
                font-family: 'Montserrat', Arial, sans-serif;
                font-size: 24px;
                line-height: 1.1;
            }
            .id-identity p {
                margin: 0 0 14px;
                font-size: 14px;
                color: rgba(255, 255, 255, 0.78);
            }
            .id-chip-row {
                display: flex;
                flex-wrap: wrap;
                gap: 10px;
            }
            .id-chip {
                display: inline-flex;
                align-items: center;
                gap: 8px;
                padding: 9px 12px;
                border-radius: 999px;
                background: rgba(255, 255, 255, 0.11);
                border: 1px solid rgba(255, 255, 255, 0.16);
                font-size: 12px;
                font-weight: 700;
            }
            .id-footer {
                display: flex;
                justify-content: space-between;
                align-items: flex-end;
                gap: 16px;
                margin-top: 24px;
                padding-top: 18px;
                border-top: 1px solid rgba(255, 255, 255, 0.16);
            }
            .id-footer small {
                display: block;
                margin-bottom: 6px;
                font-size: 10px;
                letter-spacing: 0.16em;
                text-transform: uppercase;
                color: rgba(255, 255, 255, 0.62);
            }
            .id-footer strong {
                font-size: 13px;
                line-height: 1.5;
            }
            .id-qr {
                width: 72px;
                height: 72px;
                border-radius: 20px;
                background: rgba(255, 255, 255, 0.96);
                color: var(--navy);
                display: grid;
                place-items: center;
                font-family: 'Montserrat', Arial, sans-serif;
                font-size: 10px;
                font-weight: 800;
                letter-spacing: 0.18em;
            }
            .guide-grid {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 16px;
            }
            .guide-card {
                break-inside: avoid;
                background: linear-gradient(180deg, #FFFFFF 0%, #F8FBFF 100%);
                border: 1px solid var(--line);
                border-radius: 22px;
                padding: 18px;
                box-shadow: 0 10px 22px rgba(15, 23, 42, 0.05);
            }
            .guide-head {
                display: flex;
                gap: 12px;
                align-items: flex-start;
                margin-bottom: 10px;
            }
            .guide-icon {
                width: 42px;
                height: 42px;
                border-radius: 14px;
                display: flex;
                align-items: center;
                justify-content: center;
                flex-shrink: 0;
                background: linear-gradient(135deg, #EDF3FF 0%, #FFFFFF 100%);
                border: 1px solid #D5E2F7;
                color: var(--accent);
            }
            .guide-card h3 {
                margin: 2px 0 4px;
                font-family: 'Montserrat', Arial, sans-serif;
                font-size: 16px;
                color: var(--navy);
            }
            .guide-card p {
                margin: 0 0 12px;
                font-size: 13px;
                line-height: 1.7;
                color: var(--muted-deep);
            }
            .guide-card ul {
                margin: 0;
                padding-left: 18px;
            }
            .guide-card li {
                margin: 0 0 7px;
                font-size: 12px;
                line-height: 1.6;
                color: var(--muted-deep);
            }
            .credentials-strip {
                display: grid;
                grid-template-columns: repeat(3, minmax(0, 1fr));
                gap: 12px;
                margin: 18px 0 24px;
            }
            .credentials-box {
                padding: 14px 16px;
                border-radius: 18px;
                background: linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 100%);
                border: 1px solid var(--line);
            }
            .credentials-box .label {
                margin-bottom: 6px;
                font-size: 11px;
                font-weight: 700;
                letter-spacing: 0.1em;
                text-transform: uppercase;
                color: var(--muted);
            }
            .credentials-box .value {
                font-size: 13px;
                font-weight: 700;
                line-height: 1.6;
                color: var(--navy);
                word-break: break-word;
            }
            .credentials-box .mono {
                font-family: 'SFMono-Regular', 'Consolas', 'Liberation Mono', monospace;
            }
            .doc-footer {
                display: flex;
                justify-content: space-between;
                align-items: flex-end;
                gap: 16px;
                margin-top: 26px;
                padding-top: 18px;
                border-top: 1px solid var(--line);
                font-size: 12px;
                color: #64748B;
            }
            .doc-footer strong {
                display: block;
                margin-bottom: 4px;
                color: var(--navy);
            }
            .signature-block { padding-top: 12px; }
            .signature-name {
                font-family: 'Montserrat', Arial, sans-serif;
                font-size: 15px;
                font-weight: 700;
                color: var(--navy);
            }
            .signature-role {
                margin-top: 4px;
                font-size: 12px;
                color: #64748B;
            }
            .muted { color: #64748B; }
        </style>
    `;
}

function buildOnboardingBrandLockupHtml() {
    const logoSrc = getHtmlImageSrc(path.join('public', 'logo.webp'), 'VIBESPHERE_LOGO_URL');

    return logoSrc
        ? `<div class="logo-frame"><img src="${logoSrc}" alt="VibeSphere Logo"></div>`
        : `<div class="logo-frame"><span class="logo-fallback">VS</span></div>`;
}

function buildOnboardingDocumentShell({
    badgeLabel,
    title,
    subtitle,
    issuedOn,
    headerHint,
    bodyHtml,
    footerTitle,
    footerText,
    signName,
    signRole
}) {
    const safeBadgeLabel = escapeHtml(badgeLabel || 'Onboarding Document');
    const safeTitle = escapeHtml(title || 'VibeSphere Document');
    const safeSubtitle = escapeHtml(subtitle || '');
    const safeIssuedOn = escapeHtml(issuedOn || '');
    const safeHeaderHint = escapeHtml(headerHint || '');
    const safeFooterTitle = escapeHtml(footerTitle || 'VibeSphere Media');
    const safeFooterText = escapeHtml(footerText || '');
    const safeSignName = escapeHtml(signName || 'People & Culture');
    const safeSignRole = escapeHtml(signRole || 'VibeSphere Media Pvt. Ltd.');

    return `<!DOCTYPE html>
<html lang="en">
<head>
    ${buildOnboardingDocumentStyles()}
</head>
<body>
    <div class="doc-shell">
        <div class="doc-card">
            <div class="doc-inner">
                <div class="doc-header">
                    <div class="brand-block">
                        ${buildOnboardingBrandLockupHtml()}
                        <div>
                            <h1 class="brand-title">VibeSphere Media</h1>
                            <div class="brand-subtitle">People, Performance, Precision</div>
                            <div class="brand-meta">Official onboarding communication from the VibeSphere People &amp; Culture desk.</div>
                        </div>
                    </div>
                    <div class="doc-header-meta">
                        <div class="doc-chip">${safeBadgeLabel}</div>
                        <div class="doc-header-label">Issued on</div>
                        <div class="doc-header-value">${safeIssuedOn}</div>
                        <div class="doc-header-hint">${safeHeaderHint}</div>
                    </div>
                </div>

                <h2 class="doc-title">${safeTitle}</h2>
                <p class="doc-subtitle">${safeSubtitle}</p>

                ${bodyHtml}

                <div class="doc-footer">
                    <div>
                        <strong>${safeFooterTitle}</strong>
                        <div>${safeFooterText}</div>
                    </div>
                    <div class="signature-block">
                        <div class="signature-name">${safeSignName}</div>
                        <div class="signature-role">${safeSignRole}</div>
                    </div>
                </div>
            </div>
        </div>
    </div>
</body>
</html>`;
}

function getOnboardingRoleProfile(role) {
    const normalizedRole = String(role || '').toLowerCase();

    if (/(sales|business|lead|growth|closing|executive)/.test(normalizedRole)) {
        return {
            mission: 'Drive qualified opportunities through the staff CRM, maintain disciplined follow-ups, and convert conversations into measurable revenue outcomes.',
            responsibilities: [
                'Maintain accurate client records, follow-up notes, and lead stages inside the dashboard throughout the day.',
                'Respond to assigned leads promptly, qualify needs clearly, and escalate warm opportunities without delay.',
                'Submit bounty or project work on time with supporting links, context, and clean handover notes.',
                'Coordinate with management on monthly targets, conversion pacing, and blockers that impact performance.'
            ],
            successMarkers: [
                'Consistent follow-up cadence with complete notes',
                'Timely closure updates for every active lead',
                'Professional communication across calls, chat, and email',
                'Reliable use of the wallet, payout, and attendance workflows'
            ]
        };
    }

    if (/(support|crm|helpdesk|customer|service)/.test(normalizedRole)) {
        return {
            mission: 'Deliver calm, structured, and timely client support while keeping tickets, responses, and follow-up commitments visible in the CRM.',
            responsibilities: [
                'Review assigned client tickets, confirm issue scope, and provide clear updates through the support workflow.',
                'Document every client interaction with accurate notes, status changes, and next steps for internal visibility.',
                'Escalate technical, billing, or service-critical issues to the correct owner before timelines are affected.',
                'Protect service quality by keeping communication professional, empathetic, and policy aligned at all times.'
            ],
            successMarkers: [
                'Fast first-response time on active tickets',
                'Clean ticket histories with actionable notes',
                'Clear escalation judgment and ownership discipline',
                'Consistent use of team chat and knowledge-base references'
            ]
        };
    }

    if (/(developer|engineer|web|app|tech|it|software)/.test(normalizedRole)) {
        return {
            mission: 'Build and maintain dependable digital deliverables while coordinating progress, revisions, and delivery updates through the internal workspace.',
            responsibilities: [
                'Own assigned deliverables from intake through handover with clear milestone visibility and practical communication.',
                'Maintain quality, testing discipline, and version control hygiene across ongoing technical work.',
                'Submit work links, revision notes, and completion status inside the staff dashboard so approvals remain traceable.',
                'Flag technical risks early and collaborate with project stakeholders before timelines drift.'
            ],
            successMarkers: [
                'Stable delivery quality with low rework',
                'Transparent progress reporting and handoffs',
                'Disciplined documentation of blockers and revisions',
                'Reliable coordination across chat, helpdesk, and approval workflows'
            ]
        };
    }

    if (/(designer|editor|video|content|social|marketing|creative)/.test(normalizedRole)) {
        return {
            mission: 'Create brand-aligned creative output with consistent quality, fast turnaround, and clean visibility for approvals and revisions.',
            responsibilities: [
                'Translate campaign or client briefs into polished creative deliverables that meet brand and performance standards.',
                'Maintain version clarity by uploading review-ready links, revision notes, and final assets through the dashboard.',
                'Coordinate with leads, support staff, and managers to keep timelines, feedback, and approvals synchronized.',
                'Protect quality by checking copy, structure, and asset readiness before every submission.'
            ],
            successMarkers: [
                'Consistent creative quality and brand alignment',
                'Fast revision response with organized submissions',
                'Clear asset naming, notes, and delivery hygiene',
                'Reliable collaboration using team chat and knowledge resources'
            ]
        };
    }

    if (/(hr|people|admin|operations|manager|coordinator)/.test(normalizedRole)) {
        return {
            mission: 'Keep staff operations organized, timely, and professionally documented so onboarding, approvals, and daily execution remain dependable.',
            responsibilities: [
                'Maintain accurate staff records, process updates, and workflow visibility across core operational systems.',
                'Coordinate approvals, escalations, and internal communication with strong attention to timing and completeness.',
                'Support staff through structured guidance on attendance, leaves, documents, and internal processes.',
                'Uphold confidentiality, process discipline, and professional communication across every internal touchpoint.'
            ],
            successMarkers: [
                'Orderly records and dependable follow-through',
                'Accurate coordination across approvals and staff requests',
                'Calm handling of sensitive or urgent issues',
                'Strong process compliance across the staff dashboard ecosystem'
            ]
        };
    }

    return {
        mission: 'Contribute dependable, professional work that supports the VibeSphere delivery team and keeps internal operations visible, timely, and well documented.',
        responsibilities: [
            'Execute assigned work with ownership, communication clarity, and respect for delivery timelines.',
            'Use the staff dashboard to maintain current status, submissions, approvals, and daily work records.',
            'Collaborate professionally with team members, share blockers early, and respond to feedback constructively.',
            'Represent the company well in all internal and external communication while following policy and process.'
        ],
        successMarkers: [
            'Reliable daily execution and status visibility',
            'Accurate use of the staff systems and tools',
            'Professional communication and teamwork',
            'Timely escalation of blockers or dependencies'
        ]
    };
}

function buildOnboardingGuideCard({ icon, title, body, bullets = [] }) {
    const safeTitle = escapeHtml(title || '');
    const safeBody = escapeHtml(body || '');

    return `
        <div class="guide-card">
            <div class="guide-head">
                <div class="guide-icon">${getOnboardingIconSvg(icon)}</div>
                <div>
                    <h3>${safeTitle}</h3>
                </div>
            </div>
            <p>${safeBody}</p>
            <ul>
                ${bullets.map((bullet) => `<li>${escapeHtml(bullet)}</li>`).join('')}
            </ul>
        </div>
    `;
}

function buildJoiningLetterHtml({
    staffName,
    staffRole,
    staffEmail,
    staffEmpId,
    joinDate
}) {
    const safeStaffName = escapeHtml(staffName || 'Team Member');
    const safeStaffRole = escapeHtml(staffRole || 'Staff');
    const safeStaffEmail = escapeHtml(staffEmail || 'staff@vibespheremedia.in');
    const safeStaffEmpId = escapeHtml(staffEmpId || 'VS-0000');
    const safeJoinDate = escapeHtml(joinDate || '');

    const bodyHtml = `
        <div class="doc-grid">
            <div class="section-card">
                <h2>Letter of Appointment</h2>
                <p>Dear <strong>${safeStaffName}</strong>,</p>
                <p>We are pleased to formally welcome you to <strong>VibeSphere Media</strong>. Following the completion of the selection process, you are hereby appointed to the role of <strong>${safeStaffRole}</strong> with effect from <strong>${safeJoinDate}</strong>.</p>
                <p>Your appointment reflects our confidence in your capability, professionalism, and potential contribution to the team. You are expected to carry out your responsibilities with diligence, integrity, and alignment with company policies, reporting instructions, and operational standards.</p>
                <p>Please treat this document as your official joining communication and retain it for your records.</p>
            </div>

            <div class="section-card">
                <h2>Appointment Details</h2>
                <div class="meta-grid" style="margin-top:18px;">
                    <div class="meta-card">
                        <div class="label">Employee Name</div>
                        <div class="value">${safeStaffName}</div>
                    </div>
                    <div class="meta-card">
                        <div class="label">Designation</div>
                        <div class="value">${safeStaffRole}</div>
                    </div>
                    <div class="meta-card">
                        <div class="label">Employee ID</div>
                        <div class="value">${safeStaffEmpId}</div>
                    </div>
                    <div class="meta-card">
                        <div class="label">Official Email</div>
                        <div class="value">${safeStaffEmail}</div>
                    </div>
                </div>
            </div>
        </div>

        <div class="doc-grid" style="margin-top:18px;">
            <div class="section-card">
                <h2>Joining Instructions</h2>
                <ul>
                    <li>Use your official email address for all internal communication and platform access.</li>
                    <li>Review the attached role description and welcome guide carefully before your first full working day.</li>
                    <li>Complete your first login, profile review, and dashboard orientation as part of the onboarding process.</li>
                    <li>Reach out to the People &amp; Culture desk immediately if any joining detail on this document needs correction.</li>
                </ul>
            </div>
            <div class="section-card">
                <h2>Professional Understanding</h2>
                <p>This appointment is made subject to the policies, confidentiality expectations, and performance standards communicated by VibeSphere Media. Company systems, internal resources, and client information must be handled responsibly at all times.</p>
                <p>We look forward to your contribution and wish you a successful start with the organization.</p>
            </div>
        </div>
    `;

    return buildOnboardingDocumentShell({
        badgeLabel: 'Joining Letter',
        title: 'Welcome to the VibeSphere Team',
        subtitle: 'A formal confirmation of appointment, identity setup, and joining readiness for your first working day.',
        issuedOn: joinDate,
        headerHint: `Employee ID ${staffEmpId || 'VS-0000'}`,
        bodyHtml,
        footerTitle: 'VibeSphere Media Pvt. Ltd.',
        footerText: 'This document is system generated and forms part of your official onboarding pack.',
        signName: 'People & Culture',
        signRole: 'VibeSphere Media Pvt. Ltd.'
    });
}

function buildRoleDescriptionHtml({
    staffName,
    staffRole,
    staffEmpId,
    joinDate
}) {
    const safeStaffName = escapeHtml(staffName || 'Team Member');
    const safeStaffRole = escapeHtml(staffRole || 'Staff');
    const safeStaffEmpId = escapeHtml(staffEmpId || 'VS-0000');
    const safeJoinDate = escapeHtml(joinDate || '');
    const roleProfile = getOnboardingRoleProfile(staffRole);

    const bodyHtml = `
        <div class="note-band">
            <div class="icon-wrap">${getOnboardingIconSvg('shield')}</div>
            <div>
                <strong>Role expectations and operating standards</strong>
                <span>This document outlines the role mission, day-to-day expectations, and success standards attached to the position of ${safeStaffRole}.</span>
            </div>
        </div>

        <div class="doc-grid two-col">
            <div class="section-card">
                <h2>Role Mission</h2>
                <p>Dear <strong>${safeStaffName}</strong>,</p>
                <p>You are joining VibeSphere Media as <strong>${safeStaffRole}</strong> from <strong>${safeJoinDate}</strong>. Your role exists to support dependable execution, strong collaboration, and measurable progress across the company workflow.</p>
                <p>${escapeHtml(roleProfile.mission)}</p>
                <div class="meta-grid" style="margin-top:18px;">
                    <div class="meta-card">
                        <div class="label">Assigned Role</div>
                        <div class="value">${safeStaffRole}</div>
                    </div>
                    <div class="meta-card">
                        <div class="label">Employee ID</div>
                        <div class="value">${safeStaffEmpId}</div>
                    </div>
                    <div class="meta-card">
                        <div class="label">Effective From</div>
                        <div class="value">${safeJoinDate}</div>
                    </div>
                    <div class="meta-card">
                        <div class="label">Reporting Flow</div>
                        <div class="value">Team Lead / Admin Coordination</div>
                    </div>
                </div>
            </div>

            <div class="section-card">
                <h2>Key Responsibilities</h2>
                <ul>
                    ${roleProfile.responsibilities.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
                </ul>
            </div>
        </div>

        <div class="doc-grid" style="margin-top:18px;">
            <div class="section-card">
                <h2>Success Standards</h2>
                <ul>
                    ${roleProfile.successMarkers.map((item) => `<li>${escapeHtml(item)}</li>`).join('')}
                </ul>
            </div>
            <div class="section-card">
                <h2>Operating Expectations</h2>
                <p>Your daily execution should remain visible through the staff dashboard, task updates, attendance records, and official approval systems. Internal tools are considered part of the work process, not optional add-ons.</p>
                <p>Professional conduct, responsiveness, confidentiality, and respectful collaboration are expected in every interaction with team members, leadership, and clients.</p>
            </div>
            <div class="section-card">
                <h2>Primary Internal Tools</h2>
                <ul>
                    <li>Staff Dashboard for task status, submissions, documents, and approvals</li>
                    <li>Attendance workspace for check-in, check-out, reports, and compliance records</li>
                    <li>Team Chat and Customer Support CRM for collaboration and issue movement</li>
                    <li>Knowledge Base for SOPs, scripts, reference links, and training material</li>
                </ul>
            </div>
        </div>
    `;

    return buildOnboardingDocumentShell({
        badgeLabel: 'Role Description',
        title: `${staffRole || 'Staff'} Responsibilities`,
        subtitle: 'A professional summary of the outcomes, accountability areas, and working standards expected in your role.',
        issuedOn: joinDate,
        headerHint: `Reference ${staffEmpId || 'VS-0000'}`,
        bodyHtml,
        footerTitle: 'Management Office',
        footerText: 'Please review this role note carefully and use it as the baseline for your ongoing responsibilities.',
        signName: 'Operations & Leadership',
        signRole: 'VibeSphere Media Pvt. Ltd.'
    });
}

function buildWelcomeGuideHtml({
    staffName,
    staffEmail,
    staffEmpId,
    joinDate
}) {
    const safeStaffName = escapeHtml(staffName || 'Team Member');
    const safeStaffEmail = escapeHtml(staffEmail || 'staff@vibespheremedia.in');
    const safeStaffEmpId = escapeHtml(staffEmpId || 'VS-0000');
    const safeJoinDate = escapeHtml(joinDate || '');
    const guideSections = [
        {
            icon: 'dashboard',
            title: 'Dashboard Widgets',
            body: 'Your home screen summarizes the numbers that matter first so you can see revenue progress, pending payouts, completed work, target movement, and active lead pressure at a glance.',
            bullets: [
                'Review earnings, wallet-ready amounts, and completed-task counts in one place.',
                'Use the target progress card to understand monthly pacing without opening separate reports.',
                'Check the lead activity snapshot before starting follow-ups so your priorities stay clear.'
            ]
        },
        {
            icon: 'tasks',
            title: 'My Tasks',
            body: 'This area is your live execution board for assigned leads and bounty work. It is where daily updates, status changes, notes, and work submissions should stay current.',
            bullets: [
                'Update task status after each meaningful follow-up so leadership can see progress without chasing updates.',
                'Use the bounty submission flow to share completed work links, revisions, and final delivery evidence.',
                'Refresh the panel regularly to catch new assignments or revision requests.'
            ]
        },
        {
            icon: 'attendance',
            title: 'Attendance',
            body: 'Attendance combines live shift actions and monthly visibility so your check-ins, break tracking, work hours, and reports remain accurate for payroll and compliance.',
            bullets: [
                'Use check-in, break, resume, and check-out controls from the dashboard toolbar.',
                'Review the calendar and list views to verify exact day-wise attendance records.',
                'Download or submit monthly attendance reports when approval or payroll documentation is required.'
            ]
        },
        {
            icon: 'wallet',
            title: 'Payouts & Wallet',
            body: 'The wallet workspace shows credited earnings, pending withdrawal requests, payout history, approvals, and payslip access in one organized financial view.',
            bullets: [
                'Track wallet balance, pending requests, and paid-out totals without manual reconciliation.',
                'Use the earnings ledger to see which task or project generated each credited amount.',
                'Open payslip and approval subtabs whenever you need formal monthly payment records.'
            ]
        },
        {
            icon: 'leave',
            title: 'Leave Application',
            body: 'This module is your official route for planned leave. Submit dates and reason once, then monitor the approval trail through the same dashboard instead of managing it over chat.',
            bullets: [
                'Enter start date, end date, and a clear reason before submitting.',
                'Review leave history to confirm approval, rejection, or pending status.',
                'Apply early whenever possible so scheduling and handovers can be managed smoothly.'
            ]
        },
        {
            icon: 'chat',
            title: 'Team Chat',
            body: 'Team Chat is the real-time communication layer for staff coordination. Use it for quick updates, internal collaboration, pinned notices, and work-context communication.',
            bullets: [
                'Send messages, attachments, and voice notes for faster team coordination.',
                'Check pinned communication and live status indicators before asking repeat questions.',
                'Keep conversations professional, brief, and relevant to execution or escalation.'
            ]
        },
        {
            icon: 'support',
            title: 'Customer Support CRM',
            body: 'The support workspace helps you review assigned client tickets, read issue context, add replies, and keep client communication moving through the correct internal process.',
            bullets: [
                'Read each ticket fully before responding so details are not missed.',
                'Use status, reply, and escalation actions carefully because they shape the client experience.',
                'Coordinate with internal teams quickly if the request involves billing, delivery, or technical dependencies.'
            ]
        },
        {
            icon: 'knowledge',
            title: 'Knowledge Base',
            body: 'The knowledge base stores the reusable information that keeps execution sharp: sales scripts, SOPs, pricing references, forms, links, and internal how-to material.',
            bullets: [
                'Search here first when you need policy, pitch, or process guidance.',
                'Use official documents and links from this section instead of relying on outdated copies.',
                'Return to this area during onboarding whenever a workflow or company term feels unfamiliar.'
            ]
        }
    ];

    const bodyHtml = `
        <div class="note-band">
            <div class="icon-wrap">${getOnboardingIconSvg('dashboard')}</div>
            <div>
                <strong>Welcome to your staff workspace</strong>
                <span>Hello ${safeStaffName}. This guide walks you through every major area of the VibeSphere Staff Dashboard so your first login feels structured, not overwhelming.</span>
            </div>
        </div>

        <div class="credentials-strip">
            <div class="credentials-box">
                <div class="label">Login Portal</div>
                <div class="value">vibespheremedia.in/staff-login</div>
            </div>
            <div class="credentials-box">
                <div class="label">Official Login ID</div>
                <div class="value">${safeStaffEmail}</div>
            </div>
            <div class="credentials-box">
                <div class="label">Employee Reference</div>
                <div class="value">${safeStaffEmpId}</div>
            </div>
        </div>

        <div class="section-card" style="margin-bottom:18px;">
            <h2>First Login Orientation</h2>
            <p>On your joining date of <strong>${safeJoinDate}</strong>, start by signing in with the credentials provided in your welcome email. After access is confirmed, review your dashboard widgets, verify your profile information, and understand where tasks, attendance, payouts, support items, and learning resources live.</p>
            <p>If anything looks incorrect, contact the People &amp; Culture or Admin team immediately so your account record can be corrected before routine work begins.</p>
        </div>

        <div class="guide-grid">
            ${guideSections.map((section) => buildOnboardingGuideCard(section)).join('')}
        </div>

        <div class="doc-grid" style="margin-top:18px;">
            <div class="section-card">
                <h2>Best Practices for Week One</h2>
                <ul>
                    <li>Keep your task statuses, notes, and submissions current so your work is never invisible.</li>
                    <li>Use official dashboard modules instead of informal messages for attendance, leave, payouts, and approvals.</li>
                    <li>Check the knowledge base before escalating routine process questions.</li>
                    <li>Maintain a professional tone in team chat, support replies, and all internal records.</li>
                </ul>
            </div>
        </div>
    `;

    return buildOnboardingDocumentShell({
        badgeLabel: 'Welcome Guide',
        title: 'VibeSphere Staff Dashboard Guide',
        subtitle: 'A practical walkthrough of the tools, panels, and operating flows you will use every day inside the staff ecosystem.',
        issuedOn: joinDate,
        headerHint: 'Read before your first full work cycle',
        bodyHtml,
        footerTitle: 'People & Culture Support',
        footerText: 'Use this guide as your reference during your first week and revisit it whenever you need a quick orientation.',
        signName: 'Team VibeSphere',
        signRole: 'People & Culture'
    });
}

function buildAttendanceReportHtml({ staff, monthLabel, summary, rows, generatedAt, approvalStatus }) {
    const logoSrc = getHtmlImageSrc('logo.png', 'VIBESPHERE_LOGO_URL');
    const signatureSrc = getHtmlImageSrc('signature.png', 'CEO_SIGNATURE_URL');
    const isApproved = approvalStatus === 'Approved';

    const rowHtml = rows.length ? rows.map((row) => {
        const statusKey = (row.status || 'Present').toLowerCase();
        const statusClass = statusKey === 'absent' ? 'p-absent' : (statusKey === 'leave' ? 'p-leave' : 'p-present');
        return `
            <tr>
                <td>${escapeHtml(row.date)}</td>
                <td>${escapeHtml(row.checkIn)}</td>
                <td>${escapeHtml(row.checkOut)}</td>
                <td>${escapeHtml(row.breakTime)}</td>
                <td>${escapeHtml(row.workTime)}</td>
                <td><span class="pill ${statusClass}">${escapeHtml(row.status)}</span></td>
            </tr>
        `;
    }).join('') : '<tr><td colspan="6" style="text-align:center;color:#64748b;padding:20px;">No attendance records found for this period.</td></tr>';

    return `
        <!doctype html>
        <html>
        <head>
            <meta charset="utf-8" />
            <meta name="viewport" content="width=device-width,initial-scale=1" />
            ${buildPdfShellStyles()}
        </head>
        <body>
            <div class="page">
                <div class="watermark">VIBESPHERE</div>
                <div class="head">
                    <div class="company">
                        ${logoSrc
            ? `<img src="${logoSrc}" alt="VibeSphere Media" style="width:165px;max-width:100%;height:auto;display:block;margin-bottom:8px;" />`
            : `<h1>VibeSphere Media</h1>`}
                        <p>Digital Growth, Web and Automation Studio</p>
                        <p>support@vibespheremedia.in | www.vibespheremedia.in</p>
                    </div>
                    <div class="meta">
                        <p><strong>Document:</strong> Attendance Report</p>
                        <p><strong>Period:</strong> ${escapeHtml(monthLabel)}</p>
                        <p><strong>Generated:</strong> ${escapeHtml(generatedAt)}</p>
                    </div>
                </div>

                <div class="title">
                    <h2>${escapeHtml(staff.name || 'Staff Member')} (${escapeHtml(staff.empId || 'NA')})</h2>
                    <div class="subtitle">${escapeHtml(staff.email || '')}</div>
                </div>

                <div class="grid">
                    <div class="card"><div class="label">Present Days</div><div class="value">${summary.presentDays}</div></div>
                    <div class="card"><div class="label">Absent Days</div><div class="value">${summary.absentDays}</div></div>
                    <div class="card"><div class="label">Leave Days</div><div class="value">${summary.leaveDays}</div></div>
                    <div class="card"><div class="label">Net Working Time</div><div class="value">${escapeHtml(formatHoursMinutesFromMs(summary.totalWorkingMs))}</div></div>
                </div>

                <div class="section">
                    <table>
                        <thead>
                            <tr>
                                <th style="width:16%">Date</th>
                                <th style="width:16%">Check-In</th>
                                <th style="width:16%">Check-Out</th>
                                <th style="width:16%">Break Time</th>
                                <th style="width:16%">Net Hours</th>
                                <th style="width:20%">Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${rowHtml}
                        </tbody>
                    </table>
                </div>

                <div class="foot">
                    <div class="note">This is a system-generated attendance summary prepared from daily check-in/check-out logs and approved attendance states.</div>
                    <div class="sign">
                        ${isApproved
            ? `<span style="color: green; font-weight: bold; font-size: 13px;">VERIFIED ✓</span>`
            : `<h3 style="color: red; margin: 0; font-size: 16px;">NOT VERIFIED</h3>`}
                        ${isApproved && signatureSrc
            ? `<div style="margin-top:8px;"><img src="${signatureSrc}" alt="Signature" style="width:140px;height:auto;" /></div>`
            : ''}
                        ${isApproved ? `<div style="font-size:12px;color:#0f172a;font-weight:700;margin-top:6px;">Harsh Panwar</div>` : ''}
                        <div class="line">Authorized Signatory | VibeSphere Media</div>
                    </div>
                </div>
            </div>
        </body>
        </html>
    `;
}

function buildPayslipHtml({ staff, monthLabel, summary, payoutData, generatedAt, approvalStatus }) {
    const logoSrc = getHtmlImageSrc('logo.png', 'VIBESPHERE_LOGO_URL');
    const signatureSrc = getHtmlImageSrc('signature.png', 'CEO_SIGNATURE_URL');
    const isApproved = approvalStatus === 'Approved';

    const payoutRows = payoutData.rows.length ? payoutData.rows.map((item) => `
        <tr>
            <td>${escapeHtml(item.dateLabel)}</td>
            <td>${escapeHtml(item.orderId)}</td>
            <td>${escapeHtml(item.clientName)}</td>
            <td>${escapeHtml(item.packageName)}</td>
            <td style="text-align:right;">${escapeHtml(formatINR(item.commission))}</td>
        </tr>
    `).join('') : `
        <tr>
            <td colspan="5" style="text-align:center;color:#64748b;padding:20px;">No approved task payouts found for this month.</td>
        </tr>
    `;

    return `
        <!doctype html>
        <html>
        <head>
            <meta charset="utf-8" />
            <meta name="viewport" content="width=device-width,initial-scale=1" />
            ${buildPdfShellStyles()}
            <style>
                .mono { font-variant-numeric: tabular-nums; }
                .section-table { padding: 0 24px 12px; }
                .totals {
                    padding: 0 24px 8px;
                    display: grid;
                    grid-template-columns: 1fr 1fr;
                    gap: 12px;
                }
                .total-card {
                    border: 1px solid var(--line);
                    border-radius: 10px;
                    background: #fff;
                    padding: 12px;
                }
                .total-card .k { font-size: 11px; color: var(--muted); }
                .total-card .v { margin-top: 4px; font-size: 20px; font-weight: 800; }
                .net { background: linear-gradient(120deg, #ecfeff, #f0fdfa); border-color: #99f6e4; }
            </style>
        </head>
        <body>
                <div class="page">
                    <div class="watermark">PAYSLIP</div>
                    <div class="head">
                    <div class="company">
                        ${logoSrc
            ? `<img src="${logoSrc}" alt="VibeSphere Media" style="width:165px;max-width:100%;height:auto;display:block;margin-bottom:8px;" />`
            : `<h1>VibeSphere Media</h1>`}
                        <p>Task-Based Payout Statement</p>
                        <p>support@vibespheremedia.in | www.vibespheremedia.in</p>
                    </div>
                    <div class="meta">
                        <p><strong>Document:</strong> Task Payout Slip</p>
                        <p><strong>Payout Month:</strong> ${escapeHtml(monthLabel)}</p>
                        <p><strong>Generated:</strong> ${escapeHtml(generatedAt)}</p>
                    </div>
                </div>

                <div class="title">
                    <h2>${escapeHtml(staff.name || 'Staff Member')} (${escapeHtml(staff.empId || 'NA')})</h2>
                    <div class="subtitle">${escapeHtml(staff.email || '')} | Role: ${escapeHtml(staff.role || 'Staff')}</div>
                </div>

                <div class="grid">
                    <div class="card"><div class="label">Present</div><div class="value">${summary.presentDays}</div></div>
                    <div class="card"><div class="label">Absent</div><div class="value">${summary.absentDays}</div></div>
                    <div class="card"><div class="label">Leave</div><div class="value">${summary.leaveDays}</div></div>
                    <div class="card"><div class="label">Net Worked</div><div class="value">${escapeHtml(formatHoursMinutesFromMs(summary.totalWorkingMs))}</div></div>
                </div>

                <div class="section-table">
                    <table class="mono">
                        <thead>
                            <tr>
                                <th style="width:14%">Date</th>
                                <th style="width:16%">Ref ID</th>
                                <th style="width:28%">Context</th>
                                <th style="width:22%">Task</th>
                                <th style="width:20%;text-align:right;">Payout</th>
                            </tr>
                        </thead>
                        <tbody>${payoutRows}</tbody>
                    </table>
                </div>

                <div class="totals">
                    <div class="total-card">
                        <div class="k">Approved Items</div>
                        <div class="v mono">${escapeHtml(String(payoutData.approvedTaskCount || 0))}</div>
                    </div>
                    <div class="total-card net">
                        <div class="k">Total Approved Payout</div>
                        <div class="v mono">${escapeHtml(formatINR(payoutData.totalCommission || 0))}</div>
                    </div>
                </div>

                <div class="foot">
                    <div class="note">This is a computer-generated payout slip. It reflects approved order commissions and approved task bounties for the selected month only.</div>
                    <div class="sign">
                        ${isApproved
            ? `<span style="color: green; font-weight: bold; font-size: 13px;">VERIFIED ✓</span>`
            : `<h3 style="color: red; margin: 0; font-size: 16px;">NOT VERIFIED</h3>`}
                        ${isApproved && signatureSrc
            ? `<div style="margin-top:8px;"><img src="${signatureSrc}" alt="Signature" style="width:140px;height:auto;" /></div>`
            : ''}
                        ${isApproved ? `<div style="font-size:12px;color:#0f172a;font-weight:700;margin-top:6px;">Harsh Panwar</div>` : ''}
                        <div class="line">Authorized Signatory | VibeSphere Media</div>
                    </div>
                </div>
            </div>
        </body>
        </html>
    `;
}

// ==========================================
// 🎨 PREMIUM INVOICE DESIGN (BUG FREE)
// ==========================================
function buildAgencyInvoice(doc, order) {
    const logoPath = path.join(__dirname, 'public', 'icon.png');
    const displayPrice = order.price ? order.price.replace('₹', 'INR ') : 'INR 0';

    // --- 1. HEADER ---
    try {
        if (fs.existsSync(logoPath)) {
            doc.image(logoPath, 50, 40, { width: 140 });
        }
    } catch (e) { }

    doc.font('Helvetica').fontSize(10).fillColor('#555555')
        .text('Digital Growth & Web Agency', 50, 95)
        .text('Tech Park, Jaipur, RJ 302001', 50, 110)
        .text('support@vibespheremedia.in', 50, 125)
        .text('www.vibespheremedia.in', 50, 140);

    doc.fillColor('#3b82f6').font('Helvetica-Bold').fontSize(28).text('INVOICE', 380, 45, { align: 'right', width: 160 });

    // --- 2. CLIENT & INVOICE DETAILS ---
    const detailY = 185;

    // Left Side
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(11).text('Client Details', 50, detailY);
    doc.font('Helvetica').fontSize(10).fillColor('#333333')
        .text(`Name: ${order.customerName || 'Client'}`, 50, detailY + 18)
        .text(`Email: ${order.email || 'N/A'}`, 50, detailY + 33)
        .text(`Phone: ${order.phone || 'N/A'}`, 50, detailY + 48);

    // Right Side (Fixed Bug - Strict Coordinates)
    const rightLabelX = 330;
    const rightValueX = 410;

    doc.font('Helvetica-Bold').fillColor('#000000').text('Date of Issue:', rightLabelX, detailY);
    doc.font('Helvetica').text(`${new Date(order.date).toLocaleDateString()}`, rightValueX, detailY);

    doc.font('Helvetica-Bold').text('Invoice Code:', rightLabelX, detailY + 15);
    doc.font('Helvetica').text(`${order.orderId}`, rightValueX, detailY + 15);

    doc.font('Helvetica-Bold').text('Payment ID:', rightLabelX, detailY + 30);
    doc.font('Helvetica').text(`${order.paymentId || 'N/A'}`, rightValueX, detailY + 30);

    doc.font('Helvetica-Bold').text('Status:', rightLabelX, detailY + 45);
    doc.font('Helvetica-Bold').fillColor('#16a34a').text('PAID', rightValueX, detailY + 45);

    // --- 3. TABLE HEADER ---
    const tableTop = 270;
    doc.rect(50, tableTop, 490, 25).fill('#3b82f6');

    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(10)
        .text('Description', 60, tableTop + 7)
        .text('Qty', 330, tableTop + 7)
        .text('Rate', 400, tableTop + 7)
        .text('Amount', 480, tableTop + 7);

    // --- 4. TABLE ROWS ---
    let itemsToRender = [];
    if (order.orderItems && order.orderItems.length > 0) {
        itemsToRender = order.orderItems.map(item => {
            const name = item.name || item.title || item.packageId?.title || 'Package';
            const quantity = item.quantity || 1;
            const price = item.price || item.priceAtAdd || 0;
            const currency = item.currency || order.currency || 'INR';
            return { name, quantity, price, currency };
        });
    } else {
        const name = order.package || 'VibeSphere Digital Service';
        const quantity = order.quantity || 1;
        let priceNum = 0;
        if (order.price) {
            const cleaned = order.price.replace(/[^\d.]/g, '');
            priceNum = parseFloat(cleaned) || 0;
        }
        const currency = order.currency || (order.price && order.price.includes('$') ? 'USD' : 'INR');
        itemsToRender.push({ name, quantity, price: priceNum, currency });
    }

    let currentY = tableTop + 35;
    doc.fillColor('#333333').font('Helvetica').fontSize(10);

    for (const item of itemsToRender) {
        const descHeight = doc.heightOfString(item.name, { width: 250 });

        doc.text(item.name, 60, currentY, { width: 250, align: 'left' });
        doc.text(String(item.quantity), 330, currentY);

        const cleanCurrency = item.currency === 'INR' ? 'INR' : item.currency;
        const rateText = `${cleanCurrency} ${Number(item.price).toLocaleString()}`;
        doc.text(rateText, 400, currentY);

        const amountNum = item.quantity * item.price;
        const amountText = `${cleanCurrency} ${Number(amountNum).toLocaleString()}`;
        doc.text(amountText, 480, currentY);

        const rowHeight = Math.max(descHeight, 20);
        currentY += rowHeight + 10;

        doc.moveTo(50, currentY - 5).lineTo(540, currentY - 5).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
        currentY += 10;
    }

    // --- 5. TOTAL CALCULATION ---
    const totalY = currentY + 10;

    doc.font('Helvetica-Bold').fontSize(10).fillColor('#333333')
        .text('Subtotal', 400, totalY)
        .text('Tax (0%)', 400, totalY + 20);

    doc.font('Helvetica').fontSize(10)
        .text(displayPrice, 480, totalY)
        .text('INR 0.00', 480, totalY + 20);

    doc.rect(380, totalY + 40, 160, 25).fill('#f1f5f9');

    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(11)
        .text('Total Paid', 390, totalY + 47)
        .text(displayPrice, 480, totalY + 47);


    // --- 6. TERMS & CONDITIONS (Legal Section) ---
    const termsY = totalY + 90;
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(10)
        .text('Terms & Conditions:', 50, termsY);

    doc.font('Helvetica').fontSize(9).fillColor('#64748b')
        .text('1. Full details regarding the deliverables of this package are available on our official website.', 50, termsY + 15)
        .text('2. All payments are strictly non-refundable once the project work has been initiated.', 50, termsY + 30)
        .text('3. For refund requests (valid only before work starts), contact support within 24 hours of payment.', 50, termsY + 45)
        .text('4. Any legal disputes arising from this transaction will be subject to the jurisdiction of Jaipur, India.', 50, termsY + 60)
        .text('5. This is a computer-generated invoice and does not require a physical signature.', 50, termsY + 75);
    // ==========================================
    //  Client Dashboard Tracker Note
    // ==========================================
    doc.rect(50, termsY + 100, 490, 25).fill('#f8fafc'); // Light gray SaaS box
    doc.fillColor('#475569').font('Helvetica-Bold').fontSize(9)
        .text(' Track Order History & Download Certificates at:', 60, termsY + 108);
    doc.fillColor('#3b82f6').font('Helvetica-Bold').fontSize(9)
        .text('vibespheremedia.in/dashboard', 330, termsY + 108);

    // --- 7. FOOTER ---
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#383d46')
        .text('Thank you for choosing VibeSphere Media.', 50, 750, { align: 'center', width: 490 });

    doc.end();
}

function buildSmmInvoice(doc, order) {
    const logoPath = path.join(__dirname, 'public', 'icon.png');
    const displayPrice = order.price ? order.price.replace('₹', 'INR ') : 'INR 0';

    // --- 1. HEADER ---
    try {
        if (fs.existsSync(logoPath)) {
            doc.image(logoPath, 50, 40, { width: 140 });
        }
    } catch (e) { }

    doc.font('Helvetica').fontSize(10).fillColor('#555555')
        .text('Digital Growth & Web Agency', 50, 95)
        .text('Tech Park, Jaipur, RJ 302001', 50, 110)
        .text('support@vibespheremedia.in', 50, 125)
        .text('www.vibespheremedia.in', 50, 140);

    // Using purple accent for SMM SMM style
    doc.fillColor('#7c3aed').font('Helvetica-Bold').fontSize(28).text('INVOICE', 380, 45, { align: 'right', width: 160 });

    // --- 2. CLIENT & INVOICE DETAILS ---
    const detailY = 185;

    // Left Side
    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(11).text('Client Details', 50, detailY);
    doc.font('Helvetica').fontSize(10).fillColor('#333333')
        .text(`Name: ${order.customerName || 'Client'}`, 50, detailY + 18)
        .text(`Email: ${order.email || 'N/A'}`, 50, detailY + 33)
        .text(`Phone: ${order.phone || 'N/A'}`, 50, detailY + 48);

    // Right Side
    const rightLabelX = 330;
    const rightValueX = 410;

    doc.font('Helvetica-Bold').fillColor('#000000').text('Date of Issue:', rightLabelX, detailY);
    doc.font('Helvetica').text(`${new Date(order.date).toLocaleDateString()}`, rightValueX, detailY);

    doc.font('Helvetica-Bold').text('Invoice Code:', rightLabelX, detailY + 15);
    doc.font('Helvetica').text(`${order.orderId}`, rightValueX, detailY + 15);

    doc.font('Helvetica-Bold').text('Payment ID:', rightLabelX, detailY + 30);
    doc.font('Helvetica').text(`${order.paymentId || 'N/A'}`, rightValueX, detailY + 30);

    doc.font('Helvetica-Bold').text('Status:', rightLabelX, detailY + 45);
    doc.font('Helvetica-Bold').fillColor('#16a34a').text('PAID', rightValueX, detailY + 45);

    // --- 3. TABLE HEADER ---
    const tableTop = 270;
    doc.rect(50, tableTop, 490, 25).fill('#7c3aed');

    doc.fillColor('#ffffff').font('Helvetica-Bold').fontSize(9)
        .text('Platform', 60, tableTop + 7)
        .text('Service Type', 120, tableTop + 7)
        .text('Quantity', 270, tableTop + 7)
        .text('Target Link', 340, tableTop + 7)
        .text('Amount', 510, tableTop + 7);

    // --- 4. DATA PARSING & TABLE ROWS ---
    let currentY = tableTop + 35;

    if (order.orderItems && order.orderItems.length > 0) {
        for (const item of order.orderItems) {
            const titleText = item.title || 'SMM Service';
            let pName = 'Instagram';
            if (item.packageId && String(item.packageId).includes('_')) {
                const parts = String(item.packageId).split('_');
                pName = parts[1] ? parts[1].charAt(0).toUpperCase() + parts[1].slice(1) : 'Instagram';
            } else {
                const parts = titleText.split(' ');
                pName = parts[0] || 'Instagram';
            }

            let sType = 'SMM Boost';
            let cleanText = titleText.replace(new RegExp(`^${pName}\\s+`, 'i'), '');
            cleanText = cleanText.replace(/\s*\([^)]*\)\s*$/, ''); // Remove "(1000 units)"
            if (cleanText.trim()) sType = cleanText.trim();

            let qty = 1000;
            const qtyMatch = titleText.match(/\((\d+)\s*units\)/i);
            if (qtyMatch && qtyMatch[1]) {
                qty = Number(qtyMatch[1]);
            }

            const itemCurrency = item.currency || order.currency || 'INR';
            const cleanCurrency = itemCurrency === 'INR' ? 'INR' : itemCurrency;
            const itemPriceText = `${cleanCurrency} ${Number(item.priceAtAdd || 0).toLocaleString()}`;
            const rawTarget = item.targetLink || item.instaLink || order.targetLink || order.instaLink || 'N/A';

            const cleanTextFilter = (str) => String(str || '').replace(/[^\x20-\x7E•]/g, '').trim();
            const sanitizedTarget = cleanTextFilter(rawTarget);

            // 🛡️ SMM Masking (Protect Gateways from words like 'Followers', 'Likes')
            let dynamicId = item.serviceId || item.packageId || Math.floor(1000 + Math.random() * 9000);
            if (String(dynamicId).includes('_')) dynamicId = String(dynamicId).split('_')[0];
            const sanitizedServiceType = `VibeSphere Digital Service #${dynamicId}`;

            const sanitizedPlatform = cleanTextFilter(pName);

            doc.fillColor('#333333').font('Helvetica').fontSize(9);

            const rowHeight = Math.max(
                doc.heightOfString(sanitizedServiceType, { width: 140 }),
                doc.heightOfString(sanitizedTarget, { width: 160 })
            );

            doc.text(sanitizedPlatform, 60, currentY, { width: 50 });
            doc.text(sanitizedServiceType, 120, currentY, { width: 140, lineBreak: true });
            doc.text(Number(qty).toLocaleString(), 270, currentY, { width: 60 });
            doc.text(sanitizedTarget, 340, currentY, { width: 160, lineBreak: true });
            doc.text(itemPriceText, 510, currentY, { width: 70 });

            currentY += rowHeight + 10;
            doc.moveTo(50, currentY - 5).lineTo(540, currentY - 5).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
            currentY += 10;
        }
    } else {
        let platformName = 'Instagram';
        if (order.serviceId) {
            const parts = order.serviceId.split('_');
            if (parts.length > 0) platformName = parts[0].charAt(0).toUpperCase() + parts[0].slice(1);
        } else if (order.package) {
            const parts = order.package.split(' ');
            if (parts.length > 0) platformName = parts[0];
        }

        let serviceType = 'SMM Boost';
        if (order.package) {
            let cleanText = order.package.replace(new RegExp(`^${platformName}\\s+`, 'i'), '');
            cleanText = cleanText.replace(/\s*\([^)]*\)\s*$/, '');
            if (cleanText.trim()) serviceType = cleanText.trim();
        }

        const quantity = order.quantity || 1000;
        const rawTarget = order.targetLink || order.instaLink || 'N/A';

        const cleanTextFilter = (str) => String(str || '').replace(/[^\x20-\x7E•]/g, '').trim();
        const sanitizedTarget = cleanTextFilter(rawTarget);

        // 🛡️ SMM Masking (Protect Gateways from words like 'Followers', 'Likes')
        let dynamicId = order.serviceId || order.packageId || Math.floor(1000 + Math.random() * 9000);
        if (String(dynamicId).includes('_')) dynamicId = String(dynamicId).split('_')[0];
        const sanitizedServiceType = `VibeSphere Digital Service #${dynamicId}`;

        const sanitizedPlatform = cleanTextFilter(platformName);

        doc.fillColor('#333333').font('Helvetica').fontSize(9);

        const rowHeight = Math.max(
            doc.heightOfString(sanitizedServiceType, { width: 140 }),
            doc.heightOfString(sanitizedTarget, { width: 160 })
        );

        doc.text(sanitizedPlatform, 60, currentY, { width: 50 });
        doc.text(sanitizedServiceType, 120, currentY, { width: 140, lineBreak: true });
        doc.text(Number(quantity).toLocaleString(), 270, currentY, { width: 60 });
        doc.text(sanitizedTarget, 340, currentY, { width: 160, lineBreak: true });
        doc.text(displayPrice, 510, currentY, { width: 70 });

        currentY += rowHeight + 10;
        doc.moveTo(50, currentY - 5).lineTo(540, currentY - 5).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
        currentY += 10;
    }

    // --- 5. TOTAL CALCULATION ---
    const totalY = currentY;

    doc.font('Helvetica-Bold').fontSize(10).fillColor('#333333')
        .text('Subtotal', 400, totalY)
        .text('Tax (0%)', 400, totalY + 20);

    doc.font('Helvetica').fontSize(10)
        .text(displayPrice, 480, totalY)
        .text('INR 0.00', 480, totalY + 20);

    doc.rect(380, totalY + 40, 160, 25).fill('#f1f5f9');

    doc.fillColor('#000000').font('Helvetica-Bold').fontSize(11)
        .text('Total Paid', 390, totalY + 47)
        .text(displayPrice, 480, totalY + 47);

    // --- 6. TERMS & CONDITIONS (SMM Specific Shaded Box) ---
    const termsY = totalY + 90;

    // Draw shaded box background
    doc.rect(50, termsY, 490, 115).fill('#fffbeb'); // Shaded warm amber/light yellow background
    doc.rect(50, termsY, 490, 115).strokeColor('#fef3c7').lineWidth(1).stroke(); // Subtle border

    doc.fillColor('#92400e').font('Helvetica-Bold').fontSize(10)
        .text('Important Service Terms & Conditions:', 60, termsY + 10);

    doc.font('Helvetica').fontSize(8.5).fillColor('#78350f')
        .text('1. Delivery is fully automated. Your target destination/URL MUST remain active and public during delivery.', 60, termsY + 28)
        .text('2. Please double-check target links. No refunds or redeliveries can be provided for incorrect or invalid links.', 60, termsY + 45)
        .text('3. Once processing starts, digital campaigns are strictly non-refundable. For issues, contact support within 24 hours.', 60, termsY + 62)
        .text('4. Any legal disputes arising from this transaction will be subject to the jurisdiction of Jaipur, India.', 60, termsY + 79)
        .text('5. This is a computer-generated invoice and does not require a physical signature.', 60, termsY + 96);

    // SaaS note
    doc.rect(50, termsY + 125, 490, 25).fill('#f8fafc'); // Light gray SaaS box
    doc.fillColor('#475569').font('Helvetica-Bold').fontSize(9)
        .text(' Track Order History & Progress at:', 60, termsY + 133);
    doc.fillColor('#3b82f6').font('Helvetica-Bold').fontSize(9)
        .text('vibespheremedia.in/dashboard', 260, termsY + 133);

    // --- 7. FOOTER ---
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#383d46')
        .text('Thank you for choosing VibeSphere Media.', 50, 750, { align: 'center', width: 490 });

    doc.end();
}

function buildProfessionalInvoice(doc, order) {
    if (order && order.orderType === 'smm') {
        buildSmmInvoice(doc, order);
    } else {
        buildAgencyInvoice(doc, order);
    }
}
// --- 1. Variables ---
let CURRENT_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD;

// NOTE: CORS is already configured above with credentials: true — do NOT add a second app.use(cors()) here

// ✅ 10MB Limit for Photos
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));
// ==========================================
// 🟢 GLOBAL EMAIL CASE-SENSITIVITY FIX (MASTER MIDDLEWARE)
// ==========================================
app.use((req, res, next) => {
    if (req.body) {
        // 1. Agar normal email field hai (Signup, Login, Forgot Pass, Staff Auth)
        if (typeof req.body.email === 'string') {
            req.body.email = req.body.email.toLowerCase().trim();
        }
        // 2. Agar Order Details ke andar email hai (Payment ke time)
        if (req.body.orderDetails && typeof req.body.orderDetails.email === 'string') {
            req.body.orderDetails.email = req.body.orderDetails.email.toLowerCase().trim();
        }
    }
    next();
});

// ==========================================
// 🛡️ ANTI-SPAM: OTP RATE LIMITER
// ==========================================
// Ek IP address se 15 minute mein sirf 3 baar OTP maang sakte hain
const otpLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 3, // Maximum 3 requests allowed per IP
    message: { success: false, message: "🚨 Too many OTP requests from this IP! Please wait 15 minutes to prevent spam." },
    standardHeaders: true,
    legacyHeaders: false,
});

// Ek IP address se 15 minute mein sirf 10 baar login attempts allowed hain
const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 10, // Maximum 10 requests allowed per IP
    message: { success: false, message: "Too many login attempts, please try again after 15 minutes" },
    standardHeaders: true,
    legacyHeaders: false,
});
// Frontend files serve (with dynamic About page & owner-name privacy handling)
function isAdminCookieRequest(req) {
    try {
        const token = req.cookies?.token;
        if (!token) return false;
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        return ['Admin', 'SuperAdmin', 'SubAdmin'].includes(decoded?.role);
    } catch (_e) {
        return false;
    }
}

function maskOwnerNameText(input) {
    if (input == null) return '';
    return String(input)
        .replace(/(?:Mr\.?\s+|Ms\.?\s+)?Harsh\s+(?:Panwar|Kumar)(?:'s)?/gi, 'VibeSphere Media')
        .replace(/harsh@vibespheremedia\.in/gi, 'hello@vibespheremedia.in')
        .replace(/https?:\/\/(?:t\.me|telegram\.me)\/HarshPanwar74/gi, 'https://t.me/vibespheremedia')
        .replace(/HarshPanwar74/gi, 'vibespheremedia')
        .replace(/@harsh\.kz/gi, '@vibespheremedia')
        .replace(/(?:Mr\.?\s+|Ms\.?\s+)?\bHarsh(?:'s)?\b/g, 'VibeSphere Media')
        .replace(/(?:Mr\.?\s+|Ms\.?\s+)?\bKumar(?:'s)?\b/gi, 'VibeSphere Media')
        .replace(/\bVibeSphere Media(?:\s+VibeSphere Media)+\b/g, 'VibeSphere Media')
        .replace(/Ward\s*NO\.?\s*03\s*,?\s*Village\s*1KLM\s*,?\s*Po\s*4KPD\s*,?\s*Rawla\s*Mandi\s*,?\s*Sri\s*Ganganagar\s*,?\s*Rajasthan(?:\s*[-,]?\s*335707)?/gi, 'Vijay Nagar, Indore, Madhya Pradesh 452010')
        .replace(/Kupli\s*Road\s*,?\s*Gharsana\s*,?\s*Sri\s*Ganganagar\s*,?\s*(?:<br\s*\/?>\s*)?Rajasthan(?:\s*[-,]?\s*335707)?/gi, 'Vijay Nagar, Indore, Madhya Pradesh 452010')
        .replace(/SRI\s*GANGANAGAR\s*,\s*RAJASTHAN/g, 'INDORE, MADHYA PRADESH')
        .replace(/Sri\s*Ganganagar\s*,?\s*Rajasthan\s*[-,]?\s*335707/gi, 'Vijay Nagar, Indore, Madhya Pradesh 452010')
        .replace(/Sri\s*Ganganagar\s*,?\s*Rajasthan/gi, 'Indore, Madhya Pradesh')
        .replace(/Jaipur\s*,?\s*Rajasthan(?:\s*[-,]?\s*302001)?/gi, 'Indore, Madhya Pradesh')
        .replace(/Sri\s*Ganganagar/gi, 'Indore')
        .replace(/\b(?:Rawla\s*Mandi|Gharsana|1KLM|4KPD)\b/gi, 'Vijay Nagar')
        .replace(/\bJaipur\b/gi, 'Indore')
        .replace(/\bRajasthan\b/gi, 'Madhya Pradesh')
        .replace(/\b335707\b/g, '452010')
        .replace(/<p[^>]*>\s*(?:<strong>|<b>)?\s*(?:Phone|Mobile|Tel|Telephone|WhatsApp|Contact(?:\s*(?:No|Number))?)\s*:?\s*(?:<\/strong>|<\/b>)?\s*(?:\+?91[\s-]*)?83024[\s-]*85826\s*<\/p>/gi, '')
        .replace(/(?:<br\s*\/?>\s*|\|\s*|,\s*)?(?:Phone|Mobile|Tel|Telephone|WhatsApp|Contact(?:\s*(?:No|Number))?)\s*:\s*(?:\+?91[\s-]*)?83024[\s-]*85826/gi, '')
        .replace(/https?:\/\/(?:wa\.me|api\.whatsapp\.com)\/[^\s"'<>]*83024[\s-]*85826/gi, 'mailto:mediavibesphere@gmail.com')
        .replace(/(?:\+?91[\s-]*)?83024[\s-]*85826/g, 'hello@vibespheremedia.in');
}

function sanitizePublicHtmlForOwnerPrivacy(html) {
    let out = String(html || '');
    // Remove Harsh's team card on about.html cleanly
    out = out.replace(/<!--\s*owner-card:harsh:start\s*-->[\s\S]*?<!--\s*owner-card:harsh:end\s*-->/i, '');
    // Remove Harsh's Person entry in JSON-LD founders array
    out = out.replace(/,\s*\{\s*"@type"\s*:\s*"Person"\s*,\s*"name"\s*:\s*"Harsh Panwar"\s*\}/gi, '');
    out = out.replace(/\{\s*"@type"\s*:\s*"Person"\s*,\s*"name"\s*:\s*"Harsh Panwar"\s*\}\s*,?/gi, '');
    // Remove Harsh's personal Telegram card on contact.html
    out = out.replace(/<!--\s*owner-card:telegram:start\s*-->[\s\S]*?<!--\s*owner-card:telegram:end\s*-->/i, '');
    // Remove JSON-LD telephone & WhatsApp meta snippet
    out = out.replace(/^\s*"telephone"\s*:\s*"\+?91\s*83024\s*85826"\s*,?\s*$/gim, '');
    out = out.replace(/WhatsApp:\s*\+?91\s*83024\s*85826/gi, 'Email: hello@vibespheremedia.in');
    // Remove/neutralize WhatsApp anchors pointing to 8302485826 in public HTML
    out = out.replace(/<a\b[^>]*href=["']https?:\/\/(?:wa\.me|api\.whatsapp\.com)[^"']*8302485826[^"']*["'][^>]*>[\s\S]*?<\/a>/gi, '');
    // Neutralize HR_WHATSAPP & SERVICE_WA_NUMBER constants
    out = out.replace(/const\s+HR_WHATSAPP\s*=\s*["']918302485826["']\s*;/g, 'const HR_WHATSAPP = "";');
    out = out.replace(/const\s+SERVICE_WA_NUMBER\s*=\s*["']918302485826["']\s*;/g, 'const SERVICE_WA_NUMBER = "";');
    // Update checkout placeholder email
    out = out.replace(/placeholder=["']harsh@vibespheremedia\.in["']/gi, 'placeholder="you@example.com"');
    return maskOwnerNameText(out);
}

app.use((req, res, next) => {
    if ((req.method !== 'GET' && req.method !== 'HEAD') || req.path.startsWith('/api/')) {
        return next();
    }
    if (!/\.html?$/i.test(req.path)) {
        return next();
    }
    const publicDir = path.resolve(__dirname, 'public');
    const candidate = path.resolve(publicDir, req.path.replace(/^\/+/, ''));
    const exists = candidate.startsWith(publicDir + path.sep)
        && fs.existsSync(candidate)
        && !fs.statSync(candidate).isDirectory();
    if (!exists) return next();

    const cleanPath = /^\/index\.html?$/i.test(req.path)
        ? '/'
        : req.path.replace(/\.html?$/i, '');
    const qIdx = req.originalUrl.indexOf('?');
    const qs = qIdx >= 0 ? req.originalUrl.slice(qIdx) : '';
    return res.redirect(301, `${cleanPath}${qs}`);
});

app.get(['/about', '/about.html'], async (_req, res) => {
    try {
        const settings = await getOrCreateSiteSettings();
        res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        if (settings.aboutPageMode === 'fake') {
            const fakeAboutPath = path.join(__dirname, 'public', 'abouts.html');
            if (settings.hideOwnerName) {
                const html = fs.readFileSync(fakeAboutPath, 'utf8');
                return res.type('html').send(sanitizePublicHtmlForOwnerPrivacy(html));
            }
            return res.sendFile(fakeAboutPath);
        }
        const aboutPath = path.join(__dirname, 'public', 'about.html');
        if (settings.hideOwnerName) {
            const html = fs.readFileSync(aboutPath, 'utf8');
            return res.type('html').send(sanitizePublicHtmlForOwnerPrivacy(html));
        }
        return res.sendFile(aboutPath);
    } catch (e) {
        console.error('About route error:', e);
        return res.sendFile(path.join(__dirname, 'public', 'about.html'));
    }
});

app.get('*', async (req, res, next) => {
    try {
        if (req.path.startsWith('/api/') || req.path.startsWith('/admin') || req.path.startsWith('/staff')) {
            return next();
        }
        const ext = path.extname(req.path).toLowerCase();
        if (ext && ext !== '.html' && ext !== '.htm') {
            return next();
        }

        const settings = await getOrCreateSiteSettings();
        if (!settings.hideOwnerName) return next();

        const cleanPath = req.path === '/' ? '/index.html' : (ext ? req.path : `${req.path}.html`);
        const publicDir = path.resolve(__dirname, 'public');
        const resolvedPath = path.resolve(publicDir, cleanPath.replace(/^\/+/, ''));
        if (!resolvedPath.startsWith(publicDir + path.sep) || !fs.existsSync(resolvedPath) || fs.statSync(resolvedPath).isDirectory()) {
            return next();
        }

        const html = fs.readFileSync(resolvedPath, 'utf8');
        res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        return res.type('html').send(sanitizePublicHtmlForOwnerPrivacy(html));
    } catch (_e) {
        return next();
    }
});

function resolvePublicSiteOrigin(req) {
    const rawHost = String(req?.headers?.['x-forwarded-host'] || req?.get?.('host') || '').split(',')[0].trim();
    const rawProto = String(req?.headers?.['x-forwarded-proto'] || req?.protocol || 'https').split(',')[0].trim();
    const proto = /^https?$/i.test(rawProto) ? rawProto.toLowerCase() : 'https';
    if (!rawHost) return 'https://vibespheremedia.in';
    return `${proto}://${rawHost}`;
}

app.get('/robots.txt', (req, res) => {
    const origin = resolvePublicSiteOrigin(req);
    const rules = [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /admin.html',
        'Disallow: /staff-dashboard',
        'Disallow: /staff-login',
        'Disallow: /dashboard',
        'Disallow: /cart',
        'Disallow: /checkout',
        'Disallow: /login',
        'Disallow: /magic-login',
        'Disallow: /api/',
        'Disallow: /demo/',
        '',
        `Sitemap: ${origin}/sitemap.xml`
    ].join('\n');
    res.type('text/plain').send(`${rules}\n`);
});

app.get('/sitemap.xml', async (req, res) => {
    try {
        const origin = resolvePublicSiteOrigin(req);
        const xmlEscape = (s) => String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
        const todayIso = new Date().toISOString().slice(0, 10);
        const staticPages = [
            { loc: `${origin}/`, changefreq: 'daily', priority: '1.0', lastmod: todayIso },
            { loc: `${origin}/blog`, changefreq: 'daily', priority: '0.9', lastmod: todayIso },
            { loc: `${origin}/services`, changefreq: 'weekly', priority: '0.9', lastmod: todayIso },
            { loc: `${origin}/packages`, changefreq: 'weekly', priority: '0.8', lastmod: todayIso },
            { loc: `${origin}/vibesmm`, changefreq: 'weekly', priority: '0.8', lastmod: todayIso },
            { loc: `${origin}/about`, changefreq: 'monthly', priority: '0.7', lastmod: todayIso },
            { loc: `${origin}/careers`, changefreq: 'monthly', priority: '0.6', lastmod: todayIso },
            { loc: `${origin}/contact`, changefreq: 'monthly', priority: '0.7', lastmod: todayIso }
        ];

        const publishedBlogs = await Blog.find({ status: 'Published' })
            .sort({ date: -1 })
            .select('slug date updatedAt')
            .lean();

        const blogUrls = publishedBlogs
            .filter(b => b && b.slug)
            .map((b) => {
                const modDate = new Date(b.updatedAt || b.date || Date.now());
                const lastmod = Number.isNaN(modDate.getTime()) ? new Date().toISOString().slice(0, 10) : modDate.toISOString().slice(0, 10);
                return {
                    loc: `${origin}/blog/${encodeURIComponent(b.slug)}`,
                    changefreq: 'weekly',
                    priority: '0.8',
                    lastmod
                };
            });

        const urlEntries = [...staticPages, ...blogUrls].map((entry) => (
            `  <url>\n    <loc>${xmlEscape(entry.loc)}</loc>\n    <lastmod>${xmlEscape(entry.lastmod)}</lastmod>\n    <changefreq>${xmlEscape(entry.changefreq)}</changefreq>\n    <priority>${xmlEscape(entry.priority)}</priority>\n  </url>`
        )).join('\n');

        res.set('Cache-Control', 'public, max-age=300');
        res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urlEntries}\n</urlset>\n`);
    } catch (err) {
        console.error('Sitemap generation error:', err.message);
        res.status(500).type('text/plain').send('Failed to generate sitemap');
    }
});

const INDEXNOW_KEY = String(process.env.INDEXNOW_KEY || 'vibesphereindexnow2026key9f4a8c1b').trim();

async function pingIndexNowForUrls(urls = [], originHint = '') {
    try {
        const base = String(originHint || process.env.PUBLIC_SITE_URL || 'https://vibespheremedia.in').replace(/\/+$/, '');
        const parsedBase = new URL(base);
        const host = parsedBase.hostname;
        if (!host || host === 'localhost' || host === '127.0.0.1' || host.endsWith('.local')) {
            return { skipped: true, reason: 'local-host' };
        }
        const urlList = [...new Set((Array.isArray(urls) ? urls : [urls]).map((u) => String(u || '').trim()).filter((u) => /^https?:\/\//i.test(u)))];
        if (!urlList.length) return { skipped: true, reason: 'no-urls' };

        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 5000);
        try {
            const resp = await fetch('https://api.indexnow.org/indexnow', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json; charset=utf-8' },
                signal: ctrl.signal,
                body: JSON.stringify({
                    host,
                    key: INDEXNOW_KEY,
                    keyLocation: `${parsedBase.origin}/${INDEXNOW_KEY}.txt`,
                    urlList
                })
            });
            return { ok: resp.ok, status: resp.status };
        } finally {
            clearTimeout(timer);
        }
    } catch (err) {
        console.warn('IndexNow ping warning:', err?.message || err);
        return { ok: false };
    }
}

app.get(`/${INDEXNOW_KEY}.txt`, (_req, res) => {
    res.type('text/plain').send(INDEXNOW_KEY);
});

app.get('/rss.xml', async (req, res) => {
    try {
        const origin = resolvePublicSiteOrigin(req);
        const xmlEscape = (s) => String(s || '').replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '\'': '&apos;', '"': '&quot;' }[c]));
        const posts = await Blog.find({ status: 'Published' })
            .sort({ date: -1 })
            .limit(30)
            .select('title slug metaDesc content category date')
            .lean();

        const itemsXml = posts.filter((p) => p && p.slug).map((post) => {
            const link = `${origin}/blog/${encodeURIComponent(post.slug)}`;
            const plainDesc = String(post.metaDesc || String(post.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220));
            const pubDate = (() => {
                const d = new Date(post.date || Date.now());
                return Number.isNaN(d.getTime()) ? new Date().toUTCString() : d.toUTCString();
            })();
            return [
                '    <item>',
                `      <title>${xmlEscape(post.title || 'Untitled')}</title>`,
                `      <link>${xmlEscape(link)}</link>`,
                `      <guid isPermaLink="true">${xmlEscape(link)}</guid>`,
                `      <category>${xmlEscape(post.category || 'General')}</category>`,
                `      <pubDate>${xmlEscape(pubDate)}</pubDate>`,
                `      <description>${xmlEscape(plainDesc)}</description>`,
                '    </item>'
            ].join('\n');
        }).join('\n');

        const rssXml = [
            '<?xml version="1.0" encoding="UTF-8"?>',
            '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
            '  <channel>',
            '    <title>VibeSphere Media Blog</title>',
            `    <link>${xmlEscape(origin)}/blog</link>`,
            '    <description>Digital Marketing, SEO, Instagram Growth &amp; Web Development Insights by VibeSphere Media</description>',
            '    <language>en-in</language>',
            `    <atom:link href="${xmlEscape(origin)}/rss.xml" rel="self" type="application/rss+xml" />`,
            itemsXml,
            '  </channel>',
            '</rss>'
        ].join('\n');

        res.set('Cache-Control', 'public, max-age=300');
        res.type('application/rss+xml').send(rssXml);
    } catch (err) {
        console.error('RSS feed error:', err.message);
        res.status(500).type('text/plain').send('Failed to generate RSS feed');
    }
});

app.use(express.static(path.join(__dirname, 'public'), {
    extensions: ['html', 'htm'],
    etag: true,
    setHeaders: (res, filePath) => {
        if (/\.html?$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'no-cache');
        } else if (/\.(css|js|webp|png|jpg|jpeg|svg|woff2?)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=3600');
        }
    }
}));

// Client Website Demos (/demo/<slug> -> demo/<slug>.html or demo/<slug>/index.html)
const DEMO_ROOT_DIR = path.join(__dirname, 'demo');
const DEMO_PREVIEW_BADGE_SNIPPET = `
<style id="vsm-demo-preview-style">
  #vsm-demo-preview-badge {
    position: fixed;
    left: 16px;
    bottom: 18px;
    z-index: 2147483000;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    max-width: calc(100vw - 32px);
    padding: 6px 8px 6px 12px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.78);
    backdrop-filter: blur(14px) saturate(160%);
    -webkit-backdrop-filter: blur(14px) saturate(160%);
    border: 1px solid rgba(197, 155, 71, 0.45);
    box-shadow: 0 8px 26px rgba(20, 12, 10, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.72);
    font-family: 'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
    font-size: 11.5px;
    line-height: 1.25;
    color: #1F1A17;
    box-sizing: border-box;
    transition: transform 0.2s ease, box-shadow 0.2s ease, background 0.2s ease;
  }
  #vsm-demo-preview-badge:hover {
    background: rgba(255, 255, 255, 0.92);
    box-shadow: 0 10px 30px rgba(20, 12, 10, 0.18), inset 0 1px 0 rgba(255, 255, 255, 0.85);
  }
  #vsm-demo-preview-badge .vsm-demo-link {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    color: inherit;
    text-decoration: none;
    cursor: pointer;
  }
  #vsm-demo-preview-badge .vsm-demo-dot {
    width: 7px;
    height: 7px;
    border-radius: 999px;
    background: #10B981;
    box-shadow: 0 0 0 3px rgba(16, 185, 129, 0.2);
    flex-shrink: 0;
    animation: vsmDemoPulse 2.2s ease-in-out infinite;
  }
  #vsm-demo-preview-badge .vsm-demo-text {
    letter-spacing: 0.01em;
    color: #2D2520;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  #vsm-demo-preview-badge .vsm-demo-text strong {
    font-weight: 700;
    color: #5A141E;
  }
  #vsm-demo-preview-badge .vsm-demo-sep {
    color: rgba(92, 82, 75, 0.55);
    flex-shrink: 0;
  }
  #vsm-demo-preview-badge .vsm-demo-cta {
    display: inline-flex;
    align-items: center;
    padding: 4px 10px;
    border-radius: 999px;
    background: #5A141E;
    color: #FFFFFF;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: 0.02em;
    white-space: nowrap;
    flex-shrink: 0;
    box-shadow: 0 2px 8px rgba(90, 20, 30, 0.22);
    transition: background 0.2s ease, transform 0.2s ease;
  }
  #vsm-demo-preview-badge .vsm-demo-link:hover .vsm-demo-cta {
    background: #430D15;
    transform: translateY(-0.5px);
  }
  #vsm-demo-preview-badge .vsm-demo-close {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    padding: 0;
    margin: 0;
    border: none;
    border-radius: 999px;
    background: rgba(31, 26, 23, 0.07);
    color: #5C524B;
    font-size: 12px;
    line-height: 1;
    cursor: pointer;
    flex-shrink: 0;
    transition: background 0.15s ease, color 0.15s ease;
  }
  #vsm-demo-preview-badge .vsm-demo-close:hover {
    background: rgba(90, 20, 30, 0.14);
    color: #5A141E;
  }
  @keyframes vsmDemoPulse {
    0%, 100% { box-shadow: 0 0 0 2px rgba(16, 185, 129, 0.22); }
    50% { box-shadow: 0 0 0 5px rgba(16, 185, 129, 0.08); }
  }
  @media (max-width: 767px) {
    #vsm-demo-preview-badge {
      left: 10px;
      bottom: 66px;
      max-width: calc(100vw - 82px);
      padding: 5px 6px 5px 9px;
      border-radius: 999px;
      font-size: 10px;
      gap: 5px;
    }
    #vsm-demo-preview-badge .vsm-demo-link {
      gap: 5px;
    }
    #vsm-demo-preview-badge .vsm-demo-dot {
      width: 6px;
      height: 6px;
    }
    #vsm-demo-preview-badge .vsm-demo-long,
    #vsm-demo-preview-badge .vsm-demo-sep {
      display: none;
    }
    #vsm-demo-preview-badge .vsm-demo-cta {
      padding: 3px 8px;
      font-size: 9.5px;
    }
    #vsm-demo-preview-badge .vsm-demo-close {
      width: 16px;
      height: 16px;
      font-size: 11px;
    }
  }
  @media (max-width: 420px) {
    #vsm-demo-preview-badge .vsm-demo-yours {
      display: none;
    }
  }
</style>
<aside id="vsm-demo-preview-badge" aria-label="VibeSphere Media demo preview">
  <a class="vsm-demo-link" href="/contact?ref=demo" target="_blank" rel="noopener">
    <span class="vsm-demo-dot" aria-hidden="true"></span>
    <span class="vsm-demo-text"><span class="vsm-demo-long">Live Concept </span>Preview by <strong>VibeSphere Media</strong></span>
    <span class="vsm-demo-sep" aria-hidden="true">•</span>
    <span class="vsm-demo-cta">Launch<span class="vsm-demo-yours"> Yours</span> →</span>
  </a>
  <button type="button" class="vsm-demo-close" aria-label="Hide preview badge" title="Hide preview badge" onclick="this.parentElement.remove()">×</button>
</aside>
<script>
  (function () {
    var badge = document.getElementById('vsm-demo-preview-badge');
    if (!badge) return;
    function syncBadgePosition() {
      if (window.innerWidth >= 768) {
        badge.style.bottom = '';
        badge.style.maxWidth = '';
        return;
      }
      var rightReserved = 12;
      var bottomNavHeight = 0;
      var fixedEls = document.querySelectorAll('body > nav, body > button, body > a, body > div');
      for (var i = 0; i < fixedEls.length; i++) {
        var el = fixedEls[i];
        if (!el || el === badge) continue;
        var st = window.getComputedStyle(el);
        if (st.position !== 'fixed' || st.display === 'none' || st.visibility === 'hidden') continue;
        var rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        if (rect.bottom >= window.innerHeight - 6 && rect.width >= window.innerWidth * 0.75) {
          bottomNavHeight = Math.max(bottomNavHeight, rect.height);
        } else if (rect.bottom >= window.innerHeight - 160 && rect.right >= window.innerWidth - 40 && rect.width < window.innerWidth * 0.65) {
          var gapFromRight = Math.max(0, window.innerWidth - rect.left);
          rightReserved = Math.max(rightReserved, Math.ceil(gapFromRight + 10));
        }
      }
      var targetBottom = bottomNavHeight > 0 ? Math.round(bottomNavHeight + 16) : 14;
      badge.style.bottom = targetBottom + 'px';
      badge.style.maxWidth = 'calc(100vw - ' + (rightReserved + 12) + 'px)';
    }
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', syncBadgePosition);
    } else {
      syncBadgePosition();
    }
    window.addEventListener('resize', syncBadgePosition);
  })();
</script>`;

function resolveDemoHtmlPath(rawPath) {
    if (!fs.existsSync(DEMO_ROOT_DIR)) return '';
    let decoded = '';
    try {
        decoded = decodeURIComponent(String(rawPath || ''));
    } catch (_e) {
        return '';
    }
    const cleanRel = decoded.replace(/^\/+|\/+$/g, '');
    if (!cleanRel || cleanRel.includes('..') || cleanRel.includes('\\')) return '';
    const segments = cleanRel.split('/').filter(Boolean);
    if (segments.some((s) => s.startsWith('.'))) return '';

    const exactPath = path.resolve(DEMO_ROOT_DIR, cleanRel);
    if (!exactPath.startsWith(DEMO_ROOT_DIR + path.sep)) return '';

    const candidates = /\.(html?)$/i.test(cleanRel)
        ? [exactPath]
        : [
            exactPath + '.html',
            exactPath + '.htm',
            path.join(exactPath, 'index.html'),
            path.join(exactPath, 'index.htm')
        ];
    for (const candidate of candidates) {
        if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
            return candidate;
        }
    }

    if (segments.length === 1) {
        const targetLow = segments[0].replace(/\.html?$/i, '').toLowerCase();
        try {
            const entries = fs.readdirSync(DEMO_ROOT_DIR, { withFileTypes: true });
            for (const ent of entries) {
                if (ent.name.startsWith('.')) continue;
                const baseName = ent.isDirectory() ? ent.name : ent.name.replace(/\.html?$/i, '');
                if (baseName.toLowerCase() !== targetLow) continue;
                const candidate = ent.isDirectory()
                    ? path.join(DEMO_ROOT_DIR, ent.name, 'index.html')
                    : (/\.html?$/i.test(ent.name) ? path.join(DEMO_ROOT_DIR, ent.name) : '');
                if (candidate && fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
                    return candidate;
                }
            }
        } catch (_e) { }
    }
    return '';
}

function sendDemoHtmlFile(res, filePath) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-cache');
    let html = fs.readFileSync(filePath, 'utf8');
    if (!html.includes('id="vsm-demo-preview-badge"')) {
        if (/<\/body>/i.test(html)) {
            html = html.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${DEMO_PREVIEW_BADGE_SNIPPET}\n</body>`);
        } else {
            html += `\n${DEMO_PREVIEW_BADGE_SNIPPET}`;
        }
    }
    return res.type('html').send(html);
}

app.get(['/demo', '/demo/'], (_req, res) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    return res.status(404).sendFile(path.join(__dirname, 'public', '404.html'));
});
app.use('/demo', (req, res, next) => {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    if (req.method === 'GET' || req.method === 'HEAD') {
        const htmlFile = resolveDemoHtmlPath(req.path);
        if (htmlFile) {
            return sendDemoHtmlFile(res, htmlFile);
        }
    }
    next();
}, express.static(DEMO_ROOT_DIR, {
    extensions: ['html', 'htm'],
    index: 'index.html',
    etag: true,
    setHeaders: (res, filePath) => {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
        if (/\.html?$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'no-cache');
        } else if (/\.(css|js|webp|png|jpg|jpeg|svg|woff2?)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'public, max-age=3600');
        }
    }
}));

// Dynamic page routes (serve HTML shell, JS fetches data from API)
const serveAdminDashboard = (_req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html'));
app.get(['/admin', '/admin/'], serveAdminDashboard);
app.get('/service/:id', (req, res) => res.sendFile(path.join(__dirname, 'public', 'service-details.html')));
app.get('/package/:id', (req, res) => res.sendFile(path.join(__dirname, 'public', 'package-detail.html')));
app.get('/cart', (req, res) => res.sendFile(path.join(__dirname, 'public', 'cart.html')));

// --- 2. Database Connection ---
const mongoURI = process.env.MONGO_URI;

if (mongoURI) {
    mongoose.connect(mongoURI, {
        serverSelectionTimeoutMS: 15000,
        socketTimeoutMS: 45000,
        family: 4
    })
        .then(async () => {
            console.log("✅ MongoDB Connected Successfully!");
            startDripFeedWorker();
            initEnvSmmProvider();
            startSmmProviderStatusSyncWorker();
            startStalePendingOrderCleanupWorker();
            startAutoBlogWorker();

            // ==========================================
            // 🚀 SUPER ADMIN AUTO-SEEDER
            // ==========================================
            try {
                if (typeof AdminUser !== 'undefined') {
                    const adminCount = await AdminUser.countDocuments();
                    if (adminCount === 0 && process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
                        const hashedPassword = await bcrypt.hash(process.env.ADMIN_PASSWORD, 10);
                        await AdminUser.create({
                            name: 'Super Admin',
                            email: process.env.ADMIN_EMAIL.toLowerCase(),
                            password: hashedPassword,
                            role: 'SuperAdmin',
                            permissions: { staff: true, finance: true, orders: true, smm: true, content: true, clients: true, commerce: true, helpdesk: true }
                        });
                        console.log("✅ First SuperAdmin seeded successfully:", process.env.ADMIN_EMAIL);
                    }
                }
            } catch (err) {
                console.error("❌ Admin Seeder Error:", err.message);
            }
        })
        .catch(err => console.error("❌ DB Connection Error:", err.message));
} else {
    console.warn("⚠️ WARNING: MongoDB URI missing in Environment Variables.");
}
// --- Client/User Schema (NEW) ---
const userSchema = new mongoose.Schema({
    name: String,
    email: { type: String, unique: true, required: true },
    password: { type: String, required: true },
    phone: String,
    picture: String,
    googleId: String,
    resetOtp: String,
    resetOtpExpiry: Date,
    otpRequestCount: { type: Number, default: 0 },
    otpWindowStart: Date,
    isBanned: { type: Boolean, default: false }, // 🟢 NAYA LOCK: Default koi ban nahi hoga                       
    magicToken: String,
    magicTokenExpiry: Date,

    // 🛡️ SECURITY AUDIT (Device Tracking)
    activeSessions: [{
        token: String,
        device: String,
        browser: String,
        ip: String,
        lastActive: { type: Date, default: Date.now }
    }],

    // 🤖 AUTO-ONBOARDING DATA
    isOnboarded: { type: Boolean, default: false }, // Check karega ki form bhar diya ya nahi
    brandName: { type: String, default: "" },
    brandColors: { type: String, default: "" },
    referenceLinks: { type: String, default: "" },

    // 💸 WALLET SYSTEM (Phase 1)
    walletBalance: { type: Number, default: 0 },
    walletId: { type: String, unique: true },
    walletStatus: { type: String, enum: ['Active', 'Frozen', 'Hold'], default: 'Active' },

    date: { type: Date, default: Date.now }
});

// Auto-generate unique walletId
userSchema.pre('save', function (next) {
    if (!this.walletId) {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let randomStr = '';
        for (let i = 0; i < 8; i++) {
            randomStr += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        this.walletId = `VS-W-${randomStr}`;
    }
    next();
});

userSchema.index({ phone: 1 });
userSchema.index({ date: -1 });
const User = mongoose.model('User', userSchema);

// ==========================================
// 🛡️ ADMIN USER SCHEMA (RBAC)
// ==========================================
const adminUserSchema = new mongoose.Schema({
    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, lowercase: true },
    password: { type: String, required: true },
    role: { type: String, enum: ['SuperAdmin', 'SubAdmin'], default: 'SubAdmin' },
    permissions: {
        staff: { type: Boolean, default: false },
        finance: { type: Boolean, default: false },
        orders: { type: Boolean, default: false },
        smm: { type: Boolean, default: false },
        content: { type: Boolean, default: false },
        clients: { type: Boolean, default: false },
        commerce: { type: Boolean, default: false },
        helpdesk: { type: Boolean, default: false },
    },
    isActive: { type: Boolean, default: true },
    createdAt: { type: Date, default: Date.now }
});
const AdminUser = mongoose.model('AdminUser', adminUserSchema);
// ==========================================
// 💸 PAYOUT REQUEST SCHEMA (UPDATED)
// ==========================================
const payoutSchema = new mongoose.Schema({
    staffEmail: String,
    staffName: String,
    staffEmpId: String,
    amount: Number,
    paymentMethod: String, // 'UPI' ya 'Bank'
    paymentDetails: Object, // Isme UPI ID ya Bank Details save hongi
    status: { type: String, default: 'Pending' },
    financeTransactionId: { type: mongoose.Schema.Types.ObjectId, ref: 'FinancialTransaction', default: null },
    date: { type: Date, default: Date.now }
});
const Payout = mongoose.model('Payout', payoutSchema);

// ==========================================
// 💸 PAYOUT SYSTEM APIs
// ==========================================

// 1. Staff Request Karega (Advanced)
app.post('/api/staff/request-payout', async (req, res) => {
    try {
        const { email, amount, paymentMethod, paymentDetails } = req.body;
        const staff = await Staff.findOne({ email });

        if (!staff || staff.pendingPayout <= 0) {
            return res.json({ success: false, message: "Aapke paas koi pending balance nahi hai." });
        }

        // 🟢 NAYA LOCK: Check karo ki balance se zyada toh nahi maang raha
        if (amount <= 0 || amount > staff.pendingPayout) {
            return res.json({ success: false, message: "Invalid amount! Check your pending balance." });
        }

        // Anti-Spam Check
        const existingReq = await Payout.findOne({ staffEmail: email, status: 'Pending' });
        if (existingReq) {
            return res.json({ success: false, message: "Aapki ek request pehle se pending hai!" });
        }

        const newPayout = new Payout({
            staffEmail: staff.email,
            staffName: staff.name,
            staffEmpId: staff.empId || '',
            amount: amount,
            paymentMethod: paymentMethod,
            paymentDetails: paymentDetails
        });
        await newPayout.save();

        // 🟢 REAL-TIME: Notify Admin
        io.to('Admin').emit('new_payout_request');

        res.json({ success: true, message: "Payout Request Sent to Admin Successfully! 🚀" });
    } catch (e) {
        res.status(500).json({ success: false, error: "Server Error" });
    }
});
// 4. Staff Apni Payout History Dekhega (Dashboard ke liye)
app.post('/api/staff/my-payouts', async (req, res) => {
    try {
        const { email } = req.body;
        // Staff ke email se saari requests uthao, naye wale pehle dikhao
        const payouts = await Payout.find({ staffEmail: email }).sort({ date: -1 });
        res.json({ success: true, payouts });
    } catch (e) {
        res.status(500).json({ success: false, error: "Server Error" });
    }
});
// (Baaki /api/admin/payout-requests aur /api/admin/approve-payout wahi rahenge jo tune pehle daale the)

// 🚀 THE GOD MODE BREEVO API WRAPPER (BYPASSES RENDER BLOCKS)


const transporter = {
    verify: function (callback) {
        if (process.env.BREVO_API_KEY) {
            console.log("✅ Brevo API Ready to fire on Port 443!");
            if (callback) callback(null, true);
        } else {
            console.log("❌ BREVO_API_KEY is missing in .env!");
        }
    },
    sendMail: async function (mailOptions) {
        const apiKey = process.env.BREVO_API_KEY;

        // 1. PDF Attachments ko Base64 mein convert karna (Brevo API ke liye)
        let formattedAttachments = [];
        if (mailOptions.attachments && mailOptions.attachments.length > 0) {
            for (const att of mailOptions.attachments) {
                try {
                    if (!att.content) {
                        console.error(`❌ Attachment "${att.filename}" has no content buffer — skipping.`);
                        continue;
                    }
                    formattedAttachments.push({
                        content: (typeof att.content === 'string') ? att.content : Buffer.from(att.content).toString('base64'),
                        name: att.filename || 'attachment.pdf'
                    });
                } catch (attErr) {
                    console.error(`❌ Failed to encode attachment "${att.filename}":`, attErr.message);
                }
            }
        }

        // 2. Data pack karna
        const payload = {
            sender: {
                email: mailOptions.from || process.env.EMAIL_USER,
                name: mailOptions.fromName || "VibeSphere Media"
            },
            to: [{ email: mailOptions.to }],
            subject: mailOptions.subject,
            textContent: mailOptions.text || "",
            htmlContent: mailOptions.html || "",
        };

        // 🟢 CRITICAL FIX: Add attachments to payload for Brevo API
        if (formattedAttachments.length > 0) {
            payload.attachment = formattedAttachments;
            console.log(`📎 Attaching ${formattedAttachments.length} file(s): ${formattedAttachments.map(a => a.name).join(', ')}`);
        }

        // 3. Set HTML Content
        if (mailOptions.html) {
            payload.htmlContent = mailOptions.html;
        } else if (mailOptions.text) {
            payload.htmlContent = `<p style="font-family: sans-serif; color: #333;">${mailOptions.text.replace(/\n/g, '<br>')}</p>`;
        } else {
            payload.htmlContent = "<p>Message from VibeSphere Media</p>";
        }

        // 4. Set Plain Text Content (Spam filter bypass karne ke liye)
        if (mailOptions.text) {
            payload.textContent = mailOptions.text;
        } else if (mailOptions.html) {
            payload.textContent = mailOptions.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        } else {
            payload.textContent = "Message from VibeSphere Media";
        }

        // 5. Render ke bahar API shoot karna!
        return fetch('https://api.brevo.com/v3/smtp/email', {
            method: 'POST',
            headers: {
                'accept': 'application/json',
                'api-key': apiKey,
                'content-type': 'application/json'
            },
            body: JSON.stringify(payload)
        })
            .then(res => res.json())
            .then(data => {
                if (data.messageId) console.log('✅ Email Fired Successfully via API:', data.messageId);
                else console.error('⚠️ Brevo API Response (no messageId):', JSON.stringify(data));
            })
            .catch(err => console.error('❌ Brevo API Error:', err));
    }
};

// Check if API key is loaded
transporter.verify();
// --- 🔐 CLIENT AUTH & DASHBOARD APIs ---

// --- 🔐 CLIENT AUTH & DASHBOARD APIs ---

// 1. Client Signup
// 1. Client Signup (WITH FOUNDER'S WELCOME EMAIL)
app.post('/api/auth/signup', loginLimiter, async (req, res) => {
    try {
        const { name, email, password, phone } = req.body;
        const existingUser = await User.findOne({ email });
        if (existingUser) return res.json({ success: false, message: "Email already exists!" });

        // Hash password before saving
        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = new User({ name, email, password: hashedPassword, phone });
        await newUser.save();

        // Auto-link any past guest orders matching email or phone
        try {
            const orConditions = [{ email: new RegExp(`^${newUser.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }];
            const cleanPhone = newUser.phone ? String(newUser.phone).replace(/\D/g, '') : '';
            if (cleanPhone.length >= 10 && !isDummyPhoneNumber(cleanPhone)) {
                orConditions.push({ phone: new RegExp(`${cleanPhone.slice(-10)}$`) });
            }
            await Order.updateMany(
                { userId: null, $or: orConditions },
                { $set: { userId: newUser._id } }
            );
        } catch (_linkErr) {
            console.error("Signup order auto-link error:", _linkErr);
        }

        // ==========================================
        // 🟢 THE "FOUNDER'S WELCOME" EMAIL MAGIC
        // ==========================================
        const siteSettingsForMail = await getOrCreateSiteSettings().catch(() => null);
        const hideOwnerInMail = Boolean(siteSettingsForMail?.hideOwnerName);
        let mailOptions = hideOwnerInMail
            ? {
                from: process.env.FOUNDER_EMAIL,
                fromName: "VibeSphere Media",
                to: newUser.email,
                subject: "Welcome to VibeSphere Media!",
                html: `
                    <div style="font-family: Arial, sans-serif; font-size: 15px; color: #1e293b; line-height: 1.6; max-width: 600px;">
                        <p>Hi ${newUser.name},</p>
                        <p>Welcome to VibeSphere Media! We noticed you just created an account, and our team wanted to personally reach out and welcome you to our platform.</p>
                        <p>We built VibeSphere to help businesses scale with premium digital growth and web solutions. Whenever you are ready to take the next step, our team is here to make it happen.</p>
                        <p>If you have any questions, need a custom package, or just want to discuss your business goals, <strong>reply directly to this email</strong>.</p>
                        <p>Excited to see what we build together!</p>
                        <br>
                        <p>Best regards,<br>
                        <strong>VibeSphere Media Team</strong><br>
                        <a href="https://vibespheremedia.in" style="color: #6c63ff;">vibespheremedia.in</a></p>
                    </div>
                `
            }
            : {
                from: process.env.FOUNDER_EMAIL,// 👈 Yahan apna custom founder email daal de
                fromName: "Harsh Panwar",           // 👈 Seedha tere naam se mail jayega
                to: newUser.email,
                subject: "Welcome to VibeSphere! (Quick question for you)",
                // ⚠️ Dhyan rakhna: Isme hum jaan-boojh kar koi bhari design/colors nahi daal rahe. 
                // Plain text emails Gmail ke "Promotions" tab ko bypass karke direct "Primary Inbox" me girti hain!
                html: `
                    <div style="font-family: Arial, sans-serif; font-size: 15px; color: #1e293b; line-height: 1.6; max-width: 600px;">
                        <p>Hi ${newUser.name},</p>
                        <p>I'm Harsh, the founder of VibeSphere Media. I noticed you just created an account, and I wanted to personally reach out and welcome you to our platform.</p>
                        <p>We built VibeSphere to help businesses scale with premium digital growth and web solutions. Whenever you are ready to take the next step, my team and I are here to make it happen.</p>
                        <p>If you have any questions, need a custom package, or just want to discuss your business goals, <strong>reply directly to this email</strong>. I check this inbox myself.</p>
                        <p>Excited to see what we build together!</p>
                        <br>
                        <p>Best regards,<br>
                        <strong>Harsh Panwar</strong><br>
                        CEO & Tech Head, VibeSphere<br>
                        <a href="https://vibespheremedia.in" style="color: #6c63ff;">vibespheremedia.in</a></p>
                    </div>
                `
            };

        // --- WhatsApp Welcome Alert ---
        try {
            if (newUser.phone) {
                let cleaned = newUser.phone.toString().replace(/\D/g, '');
                if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
                if (cleaned.length === 10) cleaned = '91' + cleaned;
                const alertMsg = `🎉 Welcome to VibeSphere Media!\n\nHi ${newUser.name || 'User'}, your account has been successfully created. We are thrilled to have you onboard! You can now log in and explore our services.`;
                whatsappApi.sendTextMessage(cleaned, alertMsg);
            }
        } catch (waErr) {
            console.error('WhatsApp Welcome Alert Error:', waErr);
        }

        // Email background mein shoot kar do
        try {
            transporter.sendMail(mailOptions).catch(err => console.error('Welcome Email Error:', err));
        } catch (e) { }

        res.json({ success: true, message: "Account Created! Please Login." });
    } catch (e) { res.status(500).json({ success: false, error: "Signup Failed" }); }
});

// 2. Client Login
// 2. Client Login (WITH DEVICE & LOCATION SECURITY ALERT)
app.post('/api/auth/login', loginLimiter, async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = await User.findOne({ email });

        if (user && await bcrypt.compare(password, user.password)) {
            // Ban check
            if (user.isBanned) {
                return res.json({ success: false, message: "🚫 Your account has been restricted by Admin. Contact Support." });
            }
            // ==========================================
            // 🕵️‍♂️ SECURITY AUDIT: DEVICE & BROWSER TRACKING
            // ==========================================
            const parser = new UAParser(req.headers['user-agent']);
            const agentData = parser.getResult();

            const deviceName = agentData.device.vendor
                ? `${agentData.device.vendor} ${agentData.device.model}`
                : agentData.os.name || 'Unknown Device';

            const browserName = agentData.browser.name || 'Unknown Browser';
            const ipAddress = req.headers['x-forwarded-for'] || req.socket.remoteAddress;

            // Determine Expiration and Role based on user data
            const isAdmin = user.role === 'admin' || user.role === 'Admin';
            const jwtExpiresIn = isAdmin ? '1d' : '3650d';
            const cookieMaxAge = isAdmin ? 24 * 60 * 60 * 1000 : 10 * 365 * 24 * 60 * 60 * 1000;
            const tokenRole = isAdmin ? 'Admin' : 'Client';

            // Create JWT Token
            const token = jwt.sign({
                email: user.email,
                role: tokenRole,
                name: user.name
            }, process.env.JWT_SECRET, { expiresIn: jwtExpiresIn });

            res.cookie('token', token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'Strict',
                maxAge: cookieMaxAge
            });

            user.activeSessions.push({
                token: token, // Store cookie signature for invalidation
                device: deviceName,
                browser: browserName,
                ip: ipAddress,
                lastActive: Date.now()
            });

            await user.save();
            console.log(`🛡️ New Login Alert: ${user.email} logged in from ${deviceName} using ${browserName}`);
            // ==========================================


            // Client ko turant login karwa do
            res.json({ success: true, message: "Login successful" });

            // ==========================================
            // 🟢 BACKGROUND SECURITY EMAIL PROCESS 
            // ==========================================
            try {
                // 1. Time (IST)
                const loginTime = new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

                // 2. IP Address nikalna (Render/Live server ke liye)
                let ipAddress = req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'Unknown IP';
                if (ipAddress.includes(',')) ipAddress = ipAddress.split(',')[0]; // Agar multiple IP aayen

                // 3. Device & Browser (User-Agent se)
                const userAgent = req.headers['user-agent'] || 'Unknown Device';
                let deviceSpecs = "Desktop/Laptop";
                if (userAgent.includes('Windows')) deviceSpecs = "Windows PC";
                else if (userAgent.includes('Mac OS')) deviceSpecs = "Apple Mac";
                else if (userAgent.includes('Android')) deviceSpecs = "Android Mobile";
                else if (userAgent.includes('iPhone') || userAgent.includes('iPad')) deviceSpecs = "Apple iOS Device";

                let browserSpecs = "Web Browser";
                if (userAgent.includes('Chrome')) browserSpecs = "Google Chrome";
                else if (userAgent.includes('Safari') && !userAgent.includes('Chrome')) browserSpecs = "Apple Safari";
                else if (userAgent.includes('Firefox')) browserSpecs = "Mozilla Firefox";

                const deviceInfo = `${deviceSpecs} (${browserSpecs})`;

                // 4. Location nikalna (Free IP API se)
                let location = "Unknown Location";
                if (ipAddress !== '::1' && ipAddress !== '127.0.0.1') {
                    // Agar live server par hai toh location layega
                    const geoRes = await fetch(`http://ip-api.com/json/${ipAddress}`);
                    const geoData = await geoRes.json();
                    if (geoData.status === 'success') {
                        location = `${geoData.city}, ${geoData.country}`;
                    }
                } else {
                    location = "Localhost (Testing)";
                }

                // 5. Email Design (Google Style)
                let mailOptions = {
                    from: process.env.EMAIL_USER,
                    to: user.email,
                    subject: "🚨 Security Alert: New Login from " + deviceSpecs,
                    html: `
                        <div style="font-family: 'Poppins', sans-serif; background-color: #f8fafc; padding: 40px 20px;">
                            <div style="max-width: 500px; margin: 0 auto; background-color: #ffffff; padding: 40px 30px; border-radius: 12px; box-shadow: 0 10px 30px rgba(0,0,0,0.05); border-top: 5px solid #3b82f6;">
                                <h2 style="color: #1e293b; margin-top: 0; font-size: 24px;">VibeSphere<span style="color: #6c63ff;">.</span></h2>
                                <h3 style="color: #475569; font-size: 16px; margin-bottom: 20px; border-bottom: 1px solid #e2e8f0; padding-bottom: 10px;">New Login Detected</h3>
                                
                                <p style="color: #334155; font-size: 15px;">Hi <strong>${user.name}</strong>,</p>
                                <p style="color: #475569; font-size: 15px; line-height: 1.6;">We noticed a new login to your VibeSphere Media account. Here are the details:</p>
                                
                                <div style="margin: 25px 0; padding: 20px; background: #f0f9ff; border-left: 4px solid #0284c7; border-radius: 4px;">
                                    <p style="margin: 0 0 8px 0; font-size: 14px; color: #0369a1;"><strong>⌚ Time:</strong> ${loginTime} (IST)</p>
                                    <p style="margin: 0 0 8px 0; font-size: 14px; color: #0369a1;"><strong>📱 Device:</strong> ${deviceInfo}</p>
                                    <p style="margin: 0 0 8px 0; font-size: 14px; color: #0369a1;"><strong>📍 Location:</strong> ${location}</p>
                                    <p style="margin: 0; font-size: 14px; color: #0369a1;"><strong>🌐 IP Address:</strong> ${ipAddress}</p>
                                </div>
                                
                                <p style="color: #475569; font-size: 14px;">If this was you, no further action is required.</p>
                                <p style="color: #ef4444; font-size: 13px; font-weight: 600; margin-top: 20px;">⚠️ If you don't recognize this activity, please reset your password immediately to secure your account.</p>
                                
                                <hr style="border: none; border-top: 1px solid #f1f5f9; margin: 25px 0;">
                                <p style="color: #94a3b8; font-size: 12px; margin: 0; text-align: center;">&copy; ${new Date().getFullYear()} VibeSphere Media. Keeping your data safe.</p>
                            </div>
                        </div>
                    `
                };

                // --- WhatsApp Login Alert ---
                try {
                    if (user.phone) {
                        let cleaned = user.phone.toString().replace(/\D/g, '');
                        if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
                        if (cleaned.length === 10) cleaned = '91' + cleaned;

                        const alertMsg = `🔐 Security Alert - VibeSphere Media\nHi ${user.name || 'User'}, a new login was detected on your account just now. If this was you, you can safely ignore this message. If this wasn't you, please secure your account immediately.`;

                        whatsappApi.sendTextMessage(cleaned, alertMsg);
                    }
                } catch (waErr) {
                    console.error('WhatsApp Login Alert Error:', waErr);
                }

                // --- Brevo Email Login Alert ---
                try {
                    transporter.sendMail(mailOptions).catch(err => console.error('Brevo Login Email Promise Error:', err));
                } catch (bgError) {
                    console.error('Background Email Execution Error:', bgError);
                }
            } catch (outerBgError) {
                console.error('Background Process Error:', outerBgError);
            }

        } else {
            res.json({ success: false, message: "Invalid Email or Password" });
        }
    } catch (e) { res.status(500).json({ success: false, error: "Login Error" }); }
});

// ==========================================
// ✨ MAGIC LINK LOGIN SYSTEM
// ==========================================

// 1. Send Magic Link to Email
app.post('/api/auth/send-magic-link', async (req, res) => {
    try {
        const { email } = req.body;
        const user = await User.findOne({ email });

        if (!user) return res.json({ success: false, message: "Account not found! Please signup first." });
        if (user.isBanned) return res.json({ success: false, message: "🚫 Account restricted by Admin." });

        // 1. Ek dum secure random token banao
        const rawToken = crypto.randomBytes(32).toString('hex');

        // 2. Database mein encrypt karke save karo (Bank-Level Security)
        user.magicToken = await bcrypt.hash(rawToken, 10);
        user.magicTokenExpiry = Date.now() + 15 * 60 * 1000; // 15 minute ke liye valid
        await user.save();

        // 3. Magic Link URL (Yeh frontend ka page hoga jo hum banayenge)
        const baseUrl = `${req.protocol}://${req.get('host')}`;
        const magicLink = `${baseUrl}/magic-login?email=${email}&token=${rawToken}`;

        // 4. Premium Slack-style Email Design
        let mailOptions = {
            from: process.env.EMAIL_USER,
            to: user.email,
            subject: "✨ Your VibeSphere Magic Login Link",
            html: `
                <div style="font-family: 'Poppins', sans-serif; background-color: #f8fafc; padding: 40px 20px;">
                    <div style="max-width: 500px; margin: 0 auto; background-color: #ffffff; padding: 40px 30px; border-radius: 12px; box-shadow: 0 10px 30px rgba(0,0,0,0.05); text-align: center; border-top: 5px solid #6c63ff;">
                        <h2 style="color: #1e293b; margin-top: 0; font-size: 24px;">VibeSphere<span style="color: #6c63ff;">.</span></h2>
                        <h3 style="color: #475569; font-size: 18px; margin-bottom: 20px;">Secure One-Click Login</h3>
                        <p style="color: #334155; font-size: 15px;">Hi <strong>${user.name}</strong>,</p>
                        <p style="color: #475569; font-size: 15px; margin-bottom: 30px;">Click the button below to instantly sign in to your client dashboard. No password required.</p>
                        
                        <a href="${magicLink}" style="display: inline-block; background-color: #6c63ff; color: #ffffff; text-decoration: none; padding: 14px 35px; border-radius: 8px; font-weight: 600; font-size: 16px; letter-spacing: 0.5px; transition: 0.3s;">🚀 Sign In Automatically</a>
                        
                        <p style="color: #ef4444; font-size: 13px; font-weight: 600; margin-top: 30px;">⏳ This magic link will expire in 15 minutes.</p>
                        <hr style="border: none; border-top: 1px solid #f1f5f9; margin: 25px 0;">
                        <p style="color: #94a3b8; font-size: 12px; margin: 0;">&copy; ${new Date().getFullYear()} VibeSphere Media. Secure Login Auth.</p>
                    </div>
                </div>
            `
        };

        // --- WhatsApp Magic Link Alert ---
        try {
            if (user.phone) {
                let cleaned = user.phone.toString().replace(/\D/g, '');
                if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
                if (cleaned.length === 10) cleaned = '91' + cleaned;
                const alertMsg = `🔗 Secure Login Link - VibeSphere Media\n\nHi ${user.name || 'User'}, here is your direct link to log in to your dashboard. This link is valid for a single use only:\n\n${magicLink}`;
                whatsappApi.sendTextMessage(cleaned, alertMsg);
            }
        } catch (waErr) {
            console.error('WhatsApp Magic Link Alert Error:', waErr);
        }

        try {
            transporter.sendMail(mailOptions);
        } catch (e) { console.error('Magic Link Email Error:', e); }
        res.json({ success: true, message: "✨ Magic Link sent! Check your inbox." });
    } catch (e) { res.status(500).json({ success: false, error: "Failed to send link" }); }
});
// 2. Verify Magic Link & Login
app.post('/api/auth/verify-magic-link', async (req, res) => {
    try {
        const { email, token } = req.body;
        const user = await User.findOne({ email });

        // Check karo token hai ya expire ho gaya
        if (!user || !user.magicToken || user.magicTokenExpiry < Date.now()) {
            return res.json({ success: false, message: "Link expired or invalid. Please request a new one." });
        }

        // Token match karo
        if (await bcrypt.compare(token, user.magicToken)) {
            // Success! Kachra saaf karo taaki token dobara use na ho
            user.magicToken = undefined;
            user.magicTokenExpiry = undefined;
            await user.save();
            // ==========================================
            // 🕵️‍♂️ SECURITY AUDIT (MAGIC LINK LOGIN)
            // ==========================================
            const parser = new UAParser(req.headers['user-agent']);
            const agentData = parser.getResult();

            const deviceName = agentData.device.vendor
                ? `${agentData.device.vendor} ${agentData.device.model}`
                : agentData.os.name || 'Unknown Device';

            const browserName = agentData.browser.name || 'Unknown Browser';
            // Create JWT Token
            const tokenGenerated = jwt.sign({
                email: user.email,
                role: 'Client',
                name: user.name
            }, process.env.JWT_SECRET, { expiresIn: '7d' });

            res.cookie('token', tokenGenerated, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'Strict',
                maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
            });

            console.log(`🛡️ Magic Login Alert: ${user.email} logged in from ${deviceName} using ${browserName}`);
            // ==========================================
            // Seedha login de do
            res.json({ success: true, message: "Magic link verified" });
        } else {
            res.json({ success: false, message: "Invalid Magic Link." });
        }
    } catch (e) { res.status(500).json({ success: false, error: "Verification Failed" }); }
});
// 2a. Client Forgot Password (Send OTP) - 24H ACCOUNT LIMIT SECURED
app.post('/api/auth/forgot-password', otpLimiter, async (req, res) => {
    try {
        const { email } = req.body;
        const user = await User.findOne({ email });

        if (!user) {
            return res.json({ success: false, message: "No account found with that email." });
        }

        // 🟢 THE 24-HOUR LOGIC MAGIC
        const now = Date.now();
        const windowTime = 24 * 60 * 60 * 1000; // 24 Ghante milliseconds mein

        // Agar timer shuru nahi hua, ya 24 ghante poore ho gaye, toh khata zero kar do
        if (!user.otpWindowStart || (now - user.otpWindowStart.getTime() > windowTime)) {
            user.otpWindowStart = now;
            user.otpRequestCount = 0;
        }

        // Agar 24 ghante ke andar 3 baar OTP maang liya hai, toh sidha block
        if (user.otpRequestCount >= 3) {
            return res.json({ success: false, message: "🚨 Limit Reached! You can only request 3 OTPs per 24 hours for security." });
        }

        // Limit cross nahi hui, toh counter badhao
        user.otpRequestCount += 1;
        // 🟢 ---------------------------

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        user.resetOtp = await bcrypt.hash(otp, 10);
        user.resetOtpExpiry = new Date(now + 15 * 60 * 1000); // 15 mins
        await user.save();

        let mailOptions = {
            from: process.env.EMAIL_USER,
            to: user.email,
            subject: "🔒 Secure Password Reset - VibeSphere Media",
            html: `
                <div style="font-family: 'Poppins', Helvetica, Arial, sans-serif; background-color: #f8fafc; padding: 40px 20px;">
                    <div style="max-width: 500px; margin: 0 auto; background-color: #ffffff; padding: 40px 30px; border-radius: 16px; box-shadow: 0 10px 30px rgba(0,0,0,0.08); text-align: center; border-top: 5px solid #6c63ff;">
                        <h2 style="color: #1e293b; margin-top: 0; font-size: 26px; font-weight: 700;">VibeSphere<span style="color: #6c63ff;">.</span></h2>
                        <h3 style="color: #475569; font-size: 16px; font-weight: 500; margin-bottom: 25px; border-bottom: 1px solid #e2e8f0; padding-bottom: 15px;">Account Recovery</h3>
                        <p style="color: #334155; font-size: 16px; line-height: 1.6; text-align: left;">Hi <strong>${user.name}</strong>,</p>
                        <p style="color: #475569; font-size: 15px; line-height: 1.6; text-align: left;">We received a request to reset the password for your VibeSphere Media client account. Use the OTP below to securely change your password:</p>
                        <div style="margin: 30px 0; padding: 25px; background: linear-gradient(135deg, #f3e8ff, #e0e7ff); border-radius: 12px;">
                            <p style="margin: 0 0 8px 0; font-size: 13px; color: #4f46e5; text-transform: uppercase; font-weight: 700; letter-spacing: 1px;">Verification Code</p>
                            <h1 style="margin: 0; color: #1e293b; font-size: 28px; letter-spacing: 8px; font-weight: 700;">${otp}</h1>
                        </div>
                        <p style="color: #ef4444; font-size: 14px; font-weight: 600; display: inline-block; padding: 8px 15px; background: #fee2e2; border-radius: 50px;">⏳ Valid for 15 minutes</p>
                        <p style="color: #64748b; font-size: 13px; line-height: 1.6; text-align: left; margin-top: 30px;">If you didn't request this, you can safely ignore this email.</p>
                    </div>
                </div>
            `
        };

        // --- WhatsApp Client OTP Alert ---
        try {
            if (user.phone) {
                let cleaned = user.phone.toString().replace(/\D/g, '');
                if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
                if (cleaned.length === 10) cleaned = '91' + cleaned;
                const alertMsg = `🔑 Password Reset OTP - VibeSphere Media\n\nHi ${user.name || 'User'}, your 6-digit OTP code to reset your account password is: ${otp}. Do not share this code with anyone.`;
                whatsappApi.sendTextMessage(cleaned, alertMsg);
            }
        } catch (waErr) {
            console.error('WhatsApp Client OTP Alert Error:', waErr);
        }

        try {
            transporter.sendMail(mailOptions).catch(err => console.error('Background Email Error:', err));
        } catch (e) { }
        res.json({ success: true, message: "OTP sent to your email!" });

    } catch (e) { res.status(500).json({ success: false, message: "Error processing forgot password request." }); }
});
// 2b. Client Reset Password (Verify OTP & Change)
app.post('/api/auth/reset-password', async (req, res) => {
    try {
        const { email, otp, newPassword } = req.body;
        const user = await User.findOne({ email });

        if (!user || !user.resetOtp || !user.resetOtpExpiry || user.resetOtpExpiry < Date.now()) {
            return res.json({ success: false, message: "Invalid or expired OTP." });
        }

        if (await bcrypt.compare(otp, user.resetOtp)) {
            user.password = await bcrypt.hash(newPassword, 10);
            user.resetOtp = undefined;
            user.resetOtpExpiry = undefined;
            await user.save();
            res.json({ success: true, message: "Password reset successful!" });
        } else {
            res.json({ success: false, message: "Incorrect OTP." });
        }
    } catch (e) { res.status(500).json({ success: false, message: "Error resetting password." }); }
});

// 2c. Client Change Password (Dashboard)
app.post('/api/auth/change-password', loginLimiter, async (req, res) => {
    try {
        const { email, currentPassword, newPassword } = req.body;
        const user = await User.findOne({ email });

        if (user && await bcrypt.compare(currentPassword, user.password)) {
            user.password = await bcrypt.hash(newPassword, 10);
            await user.save();
            res.json({ success: true, message: "Password changed successfully!" });
        } else {
            res.json({ success: false, message: "Incorrect current password." });
        }
    } catch (e) { res.status(500).json({ success: false, message: "Error changing password." }); }
});

function isOrderPaymentPaid(paymentStatus = '') {
    return /^(?:paid(?:\b.*)?|completed)$/i.test(String(paymentStatus || '').trim());
}

function isSmmOrderRefillEligible(order) {
    if (!order || order.orderType !== 'smm') return false;
    if (!isOrderPaymentPaid(order.paymentStatus)) return false;
    const statusLower = String(order.workStatus || order.status || '').trim().toLowerCase();
    if (!['completed', 'done'].includes(statusLower)) return false;
    const refillText = String(order.selectedRefill || order.refill || '').trim();
    if (!refillText) return false;
    if (/^(?:no|none|n\/a|nil|no\s*refill|0|0\s*days?|-)$/i.test(refillText)) return false;
    return true;
}

function getSmmRefillAvailability(order) {
    const windowMs = 24 * 60 * 60 * 1000;
    const now = Date.now();
    const completedAnchorRaw = order?.completedAt || order?.updatedAt || order?.createdAt;
    const completedAnchorTs = completedAnchorRaw ? new Date(completedAnchorRaw).getTime() : 0;
    const initialUnlockTs = Number.isFinite(completedAnchorTs) && completedAnchorTs > 0 ? completedAnchorTs + windowMs : 0;

    const lastRefillTs = order?.lastRefillAt ? new Date(order.lastRefillAt).getTime() : 0;
    const cooldownUnlockTs = Number.isFinite(lastRefillTs) && lastRefillTs > 0 ? lastRefillTs + windowMs : 0;

    const unlockTs = Math.max(initialUnlockTs, cooldownUnlockTs);
    const remainingMs = Math.max(0, unlockTs - now);
    const waitType = cooldownUnlockTs >= initialUnlockTs && cooldownUnlockTs > now ? 'cooldown' : 'initial_wait';
    return {
        available: remainingMs <= 0,
        unlockAt: unlockTs > 0 ? new Date(unlockTs).toISOString() : null,
        remainingMs,
        waitType
    };
}

// 3. Get Client Orders (Dashboard)
app.post('/api/client/my-orders', checkAuth, async (req, res) => {
    try {
        const userEmail = String(req.user.email || '').trim().toLowerCase();
        const userId = req.user._id;
        const userPhone = req.user.phone ? String(req.user.phone).replace(/\D/g, '') : '';
        const bodyEmail = req.body?.email ? String(req.body.email).trim().toLowerCase() : '';
        const bodyPhone = req.body?.phone ? String(req.body.phone).replace(/\D/g, '') : '';

        const orConditions = [];
        if (userId) {
            orConditions.push({ userId: userId });
        }
        if (userEmail) {
            orConditions.push({ email: new RegExp(`^${userEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
        }
        if (bodyEmail && bodyEmail !== userEmail) {
            orConditions.push({ email: new RegExp(`^${bodyEmail.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') });
        }

        const cleanUserPhone = userPhone.length >= 10 ? userPhone.slice(-10) : '';
        if (cleanUserPhone && !isDummyPhoneNumber(cleanUserPhone)) {
            orConditions.push({ phone: new RegExp(`${cleanUserPhone}$`) });
        }
        const cleanBodyPhone = bodyPhone.length >= 10 ? bodyPhone.slice(-10) : '';
        if (cleanBodyPhone && cleanBodyPhone !== cleanUserPhone && !isDummyPhoneNumber(cleanBodyPhone)) {
            orConditions.push({ phone: new RegExp(`${cleanBodyPhone}$`) });
        }

        if (orConditions.length === 0) {
            return res.json({ success: true, orders: [] });
        }

        const query = {
            $and: [
                { orderType: { $ne: 'wallet_topup' } },
                { $or: orConditions }
            ]
        };

        const myOrdersRaw = await Order.find(query).sort({ _id: -1 }).lean();

        // Silently link any unlinked guest orders to this userId
        if (userId && myOrdersRaw.length > 0) {
            const unlinkedOrderIds = myOrdersRaw.filter(o => !o.userId).map(o => o._id);
            if (unlinkedOrderIds.length > 0) {
                Order.updateMany({ _id: { $in: unlinkedOrderIds } }, { $set: { userId: userId } }).catch(err => {
                    console.error("Auto-linking orders error:", err);
                });
            }
        }

        const myOrders = myOrdersRaw.map((rawOrder) => sanitizeOrderForClient(rawOrder));

        res.json({ success: true, orders: myOrders });
    } catch (e) {
        console.error("Fetch Error in /api/client/my-orders:", e);
        res.status(500).json({ success: false, error: "Fetch Error" });
    }
});

function doesUserOwnOrder(reqUser, order) {
    if (!reqUser || !order) return false;
    const reqUserId = reqUser._id ? String(reqUser._id) : '';
    const reqEmail = String(reqUser.email || '').trim().toLowerCase();
    const reqPhone = String(reqUser.phone || '').replace(/\D/g, '').slice(-10);
    const ordUserId = order.userId ? String(order.userId) : '';
    const ordEmail = String(order.email || '').trim().toLowerCase();
    const ordPhone = String(order.phone || '').replace(/\D/g, '').slice(-10);
    return Boolean(
        (reqUserId && ordUserId && reqUserId === ordUserId)
        || (reqEmail && ordEmail && reqEmail === ordEmail)
        || (reqPhone && ordPhone && reqPhone.length === 10 && !isDummyPhoneNumber(reqPhone) && reqPhone === ordPhone)
    );
}

function sanitizeOrderForClient(rawOrder) {
    const plain = (rawOrder && typeof rawOrder.toObject === 'function') ? rawOrder.toObject() : { ...rawOrder };
    const {
        providerId, providerName, providerServiceId, providerOrderId,
        providerCharge, providerError, ...clientOrder
    } = plain;
    clientOrder.canLiveSync = Boolean(providerId && providerOrderId);
    clientOrder.refillEligible = isSmmOrderRefillEligible(plain);
    if (clientOrder.refillEligible) {
        const avail = getSmmRefillAvailability(plain);
        clientOrder.refillAvailableAt = avail.unlockAt;
        clientOrder.refillWaitType = avail.waitType;
    }
    if (!clientOrder.cancelReason && /^(?:failed|rejected)$/i.test(String(clientOrder.paymentStatus || ''))) {
        clientOrder.cancelReason = 'Payment verification failed. Your payment proof could not be verified — please pay again or contact support with your UTR.';
    }
    if (String(clientOrder.providerStatus || '').toLowerCase() === 'partial' && String(clientOrder.status || '').toLowerCase() === 'review') {
        clientOrder.status = 'Partial';
        clientOrder.workStatus = 'Partial';
    }
    if (!clientOrder.cancelReason && providerError && isProviderServiceUnavailableError(providerError)) {
        clientOrder.status = 'Cancelled';
        clientOrder.workStatus = 'Cancelled';
        clientOrder.cancelReason = GENERIC_SMM_UNAVAILABLE_REASON;
    }
    const qty = Number(clientOrder.quantity || 0);
    if (qty > 0 && clientOrder.orderType === 'smm') {
        const hasRemains = clientOrder.providerRemains !== undefined && clientOrder.providerRemains !== null;
        if (hasRemains) {
            const clampedRemains = Math.max(0, Math.min(qty, Number(clientOrder.providerRemains)));
            if (!clientOrder.deliveredQuantity && clampedRemains < qty) {
                clientOrder.deliveredQuantity = Math.max(0, qty - clampedRemains);
            }
        }
        if (/^(?:done|completed)$/i.test(String(clientOrder.workStatus || clientOrder.status || ''))) {
            clientOrder.deliveredQuantity = qty;
        }
    }
    if (String(clientOrder.status || '').toLowerCase() === 'partial' && !clientOrder.cancelReason) {
        const remains = Math.max(0, Math.min(qty, Number(clientOrder.providerRemains ?? qty)));
        const delivered = Math.max(0, qty - remains);
        const paidAmt = Number(clientOrder.finalAmount || clientOrder.orderAmount || 0);
        const refundAmt = qty > 0 && paidAmt > 0 ? Number(((remains / qty) * paidAmt).toFixed(2)) : 0;
        clientOrder.deliveredQuantity = delivered;
        clientOrder.partialRefundAmount = refundAmt;
        if (!clientOrder.refundStatus || clientOrder.refundStatus === 'None') {
            clientOrder.refundStatus = refundAmt > 0 ? 'Pending' : 'None';
        }
        clientOrder.cancelReason = `Partially completed (${delivered.toLocaleString()} of ${qty.toLocaleString()} delivered, ${remains.toLocaleString()} remaining).${clientOrder.refundStatus === 'Refunded' && refundAmt > 0 ? ` ✅ ₹${refundAmt} refunded (${clientOrder.refundMethod === 'original_source' ? 'Original Source' : 'VibeSphere Wallet'}).` : (refundAmt > 0 ? ` Refund of ₹${refundAmt} is pending — our team will process it shortly.` : '')}`;
    }
    return clientOrder;
}

// 3b. Client-Initiated Live Delivery Status Sync (60s cooldown)
app.post('/api/client/orders/:orderId/sync-status', checkAuth, async (req, res) => {
    try {
        const order = await Order.findOne({ orderId: req.params.orderId });
        if (!order) return res.status(404).json({ success: false, error: 'Order not found.' });
        if (!doesUserOwnOrder(req.user, order)) {
            return res.status(403).json({ success: false, error: 'Unauthorized order access.' });
        }
        if (order.orderType !== 'smm') {
            return res.json({ success: true, order: sanitizeOrderForClient(order), message: 'Status refreshed.' });
        }

        const lastCheckedTs = order.providerLastCheckedAt ? new Date(order.providerLastCheckedAt).getTime() : 0;
        const cooldownMs = 60 * 1000;
        if (lastCheckedTs > 0 && (Date.now() - lastCheckedTs) < cooldownMs) {
            const waitSecs = Math.max(1, Math.ceil((cooldownMs - (Date.now() - lastCheckedTs)) / 1000));
            return res.json({
                success: true,
                order: sanitizeOrderForClient(order),
                cooldownSeconds: waitSecs,
                message: `Progress is already up to date (next live check in ${waitSecs}s).`
            });
        }

        if (order.providerId && order.providerOrderId && isOrderPaymentPaid(order.paymentStatus)) {
            try {
                await syncSmmOrderStatusFromProvider(order);
            } catch (_syncErr) {
                order.providerLastCheckedAt = new Date();
                await order.save().catch(() => {});
            }
        }
        return res.json({
            success: true,
            order: sanitizeOrderForClient(order),
            message: 'Live order progress synced!'
        });
    } catch (e) {
        console.error('Client Order Sync Error:', e?.message || e);
        res.status(500).json({ success: false, error: 'Unable to refresh order progress right now.' });
    }
});

// 3c. Client-Initiated Refill for Refill-Guaranteed SMM Orders
app.post('/api/client/orders/:orderId/refill', checkAuth, async (req, res) => {
    try {
        const order = await Order.findOne({ orderId: req.params.orderId });
        if (!order) return res.status(404).json({ success: false, error: 'Order not found.' });

        if (!doesUserOwnOrder(req.user, order)) {
            return res.status(403).json({ success: false, error: 'Unauthorized order access.' });
        }

        if (!isSmmOrderRefillEligible(order)) {
            return res.status(400).json({ success: false, error: 'Refill is only available on completed SMM orders covered by a refill guarantee.' });
        }

        const avail = getSmmRefillAvailability(order);
        if (!avail.available) {
            const totalMins = Math.max(1, Math.ceil(avail.remainingMs / 60000));
            const hrsLeft = Math.floor(totalMins / 60);
            const minsLeft = totalMins % 60;
            const timeLabel = `${hrsLeft}h ${minsLeft}m`;
            const errMsg = avail.waitType === 'cooldown'
                ? `Refill already requested recently. Next refill will be available in ${timeLabel}.`
                : `Refill unlocks 24 hours after completion. Available in ${timeLabel}.`;
            return res.status(429).json({
                success: false,
                refillAvailableAt: avail.unlockAt,
                error: errMsg
            });
        }

        if (order.providerId && order.providerOrderId) {
            const provider = await SmmProvider.findById(order.providerId);
            if (provider) {
                try {
                    await callSmmProviderApi(provider, 'refill', { order: order.providerOrderId });
                } catch (provErr) {
                    console.error(`❌ [Client Refill] Order ${order.orderId} refill error:`, provErr?.message || provErr);
                    return res.status(400).json({
                        success: false,
                        error: 'Refill could not be triggered automatically right now (it may be within the initial wait window or no drop detected). Please contact support if drops persist.'
                    });
                }
            }
        }

        order.lastRefillAt = new Date();
        order.refillStatus = 'Requested';
        await order.save();

        res.json({
            success: true,
            refillStatus: order.refillStatus,
            lastRefillAt: order.lastRefillAt,
            message: '♻️ Refill request submitted! Drop recovery is now in progress.'
        });
    } catch (e) {
        console.error('Client Refill Error:', e);
        res.status(500).json({ success: false, error: 'Unable to submit refill request right now.' });
    }
});
// ==========================================
// 🛡️ CLIENT SECURITY & DEVICE MANAGEMENT APIs
// ==========================================

// 1. Get Login History
app.post('/api/client/security-data', checkAuth, async (req, res) => {
    try {
        const email = req.user.email;
        const user = await User.findOne({ email });

        if (user) {
            // Latest login sabse upar dikhane ke liye reverse kar diya
            res.json({ success: true, sessions: user.activeSessions.reverse() });
        } else {
            res.json({ success: false, message: "User not found" });
        }
    } catch (e) { res.status(500).json({ success: false, error: "Server Error" }); }
});

// 2. Log Out of All Other Devices
app.post('/api/client/logout-other-devices', checkAuth, async (req, res) => {
    try {
        const email = req.user.email;
        const user = await User.findOne({ email });

        if (user && user.activeSessions.length > 0) {
            // Sirf current (sabse recent) login ko bacha lo, baaki sab uda do
            const currentSession = user.activeSessions[0];
            user.activeSessions = [currentSession];
            await user.save();

            res.json({ success: true, message: "Successfully logged out of all other devices! 🛡️" });
        } else {
            res.json({ success: false });
        }
    } catch (e) { res.status(500).json({ success: false, error: "Server Error" }); }
});
// ==========================================
// 🤖 AUTO-ONBOARDING APIs
// ==========================================

// 1. Client Submit karega apna Onboarding Form
app.post('/api/client/submit-onboarding', async (req, res) => {
    try {
        const { email, brandName, brandColors, referenceLinks } = req.body;

        await User.findOneAndUpdate(
            { email: email },
            {
                brandName: brandName,
                brandColors: brandColors,
                referenceLinks: referenceLinks,
                isOnboarded: true // 🟢 Mark as completed!
            }
        );

        res.json({ success: true, message: "Brand details saved successfully! 🚀" });
    } catch (e) {
        res.status(500).json({ success: false, error: "Server Error" });
    }
});

// 2. Dashboard load hone par check karega ki client naya hai ya purana
app.post('/api/client/check-onboarding', async (req, res) => {
    try {
        const { email } = req.body;
        const user = await User.findOne({ email });

        if (user) {
            res.json({ success: true, isOnboarded: user.isOnboarded });
        } else {
            res.json({ success: false });
        }
    } catch (e) {
        res.status(500).json({ success: false });
    }
});
// --- Order Schema ---
const orderSchema = new mongoose.Schema({
    orderId: String,
    paymentId: String,
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    customerName: String,
    email: String,
    phone: String,
    package: String,
    price: String,
    orderAmount: { type: Number, default: 0 },
    orderItems: { type: Array, default: [] },
    instaLink: String,
    date: String,
    paymentStatus: { type: String, default: 'Pending' },
    paymentMethod: { type: String, default: '' },
    workStatus: { type: String, default: 'Work Pending' },
    status: { type: String, default: 'Work Pending' },
    finalAmount: { type: Number, default: 0 },
    manualPaymentProof: { type: String, default: '' },
    dealToken: { type: String, default: '' },
    totalProjectAmount: { type: Number, default: 0 },
    paidAmount: { type: Number, default: 0 },
    remainingAmount: { type: Number, default: 0 },
    paymentStage: { type: String, enum: ['full', 'advance', 'balance'], default: 'full' },
    pendingBalancePayment: { type: mongoose.Schema.Types.Mixed, default: null },
    paymentHistory: { type: Array, default: [] },

    // SMM specific fields
    orderType: { type: String, enum: ['agency', 'smm', 'wallet_topup'], default: 'agency' },
    targetLink: { type: String, default: '' },
    quantity: { type: Number, default: 0 },
    serviceId: { type: String, default: '' },
    selectedVariantName: { type: String, default: '' },
    selectedVariantId: { type: Number, default: null },
    selectedCountry: { type: String, default: '' },
    selectedQuality: { type: String, default: '' },
    selectedSpeed: { type: String, default: '' },
    selectedRefill: { type: String, default: '' },
    selectedVariantBasePrice: { type: Number, default: 0 },
    selectedVariantDiscountPercent: { type: Number, default: 0 },
    selectedVariantDiscountAmount: { type: Number, default: 0 },
    selectedVariantEffectivePrice: { type: Number, default: 0 },
    isDripFeed: { type: Boolean, default: false },
    runs: { type: Number, default: 1 },
    interval: { type: Number, default: 0 }, // in minutes
    quantityPerRun: { type: Number, default: 0 },
    remainingRuns: { type: Number, default: 0 },
    nextRunAt: { type: Date, default: null },
    extraInput: { type: String, default: '' },
    extraInputType: { type: String, default: 'none' },
    couponCode: { type: String, default: '' },
    couponModule: { type: String, default: '' },
    couponDiscountAmount: { type: Number, default: 0 },
    couponFinalTotal: { type: Number, default: 0 },
    upiDiscountAmount: { type: Number, default: 0 },

    // 🔌 External SMM API v2 Provider Tracking
    providerId: { type: mongoose.Schema.Types.ObjectId, ref: 'SmmProvider', default: null },
    providerName: { type: String, default: '' },
    providerServiceId: { type: String, default: '' },
    providerOrderId: { type: String, default: '' },
    providerStatus: { type: String, default: '' },
    providerCharge: { type: Number, default: 0 },
    providerRemains: { type: Number, default: 0 },
    providerStartCount: { type: Number, default: 0 },
    providerError: { type: String, default: '' },
    providerLastCheckedAt: { type: Date, default: null },
    cancelReason: { type: String, default: '' },
    deliveredQuantity: { type: Number, default: 0 },
    partialRefundAmount: { type: Number, default: 0 },
    partialRefundCredited: { type: Boolean, default: false },
    refundStatus: { type: String, enum: ['None', 'Pending', 'Refunded'], default: 'None' },
    refundMethod: { type: String, default: '' }, // 'wallet' | 'original_source'
    refundReferenceId: { type: String, default: '' },
    refundedAt: { type: Date, default: null },
    lastRefillAt: { type: Date, default: null },
    refillStatus: { type: String, default: '' },
    completedAt: { type: Date, default: null },

    // 🟢 NAYA: Commission Engine Fields
    assignedStaff: { type: String, default: '' }, // Staff ka email jisne pitch kiya tha
    assignedAt: { type: Date, default: null },
    commissionValue: { type: Number, default: 0 }, // 20% cut kitna bana
    payoutStatus: { type: String, default: 'Unpaid' } // Unpaid ya Paid
}, { timestamps: true });
orderSchema.index({ orderId: 1 });
orderSchema.index({ paymentId: 1 });
orderSchema.index({ orderType: 1, _id: -1 });
orderSchema.index({ paymentStatus: 1, orderType: 1, _id: -1 });
orderSchema.index({ userId: 1, _id: -1 });
orderSchema.index({ email: 1, _id: -1 });
orderSchema.index({ createdAt: -1 });
orderSchema.index({ dealToken: 1 });
const Order = mongoose.model('Order', orderSchema);

const customDealSchema = new mongoose.Schema({
    token: { type: String, required: true, unique: true, trim: true, uppercase: true },
    title: { type: String, required: true, trim: true },
    clientName: { type: String, default: '', trim: true },
    clientEmail: { type: String, default: '', trim: true, lowercase: true },
    clientPhone: { type: String, default: '', trim: true },
    notes: { type: String, default: '', trim: true },
    totalAmount: { type: Number, required: true, min: 1 },
    advanceAmount: { type: Number, required: true, min: 1 },
    paidAmount: { type: Number, default: 0 },
    remainingAmount: { type: Number, default: 0 },
    currency: { type: String, enum: ['INR', 'USD'], default: 'INR' },
    allowFullToggle: { type: Boolean, default: true },
    linkedOrderId: { type: String, default: '' },
    status: { type: String, enum: ['Active', 'Partially Paid', 'Paid', 'Cancelled'], default: 'Active' },
    createdBy: { type: String, default: '' },
    milestones: { type: Array, default: [] }
}, { timestamps: true });
const CustomDeal = mongoose.models.CustomDeal || mongoose.model('CustomDeal', customDealSchema);

function generateDealToken() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = 'DEAL-';
    for (let i = 0; i < 6; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return code;
}

function resolveDealInstallment(deal, { payMode = 'advance', customAmount = null } = {}) {
    if (!deal) throw Object.assign(new Error('Custom deal not found.'), { status: 404 });
    if (deal.status === 'Cancelled') throw Object.assign(new Error('This custom payment link has been cancelled.'), { status: 400 });
    const total = Number(deal.totalAmount || 0);
    const paidSoFar = Math.max(0, Number(deal.paidAmount || 0));
    const remaining = Math.max(0, Number((total - paidSoFar).toFixed(2)));
    if (remaining <= 0 || deal.status === 'Paid') {
        throw Object.assign(new Error('This deal is already paid in full.'), { status: 400 });
    }

    const mode = String(payMode || '').trim().toLowerCase();
    const parsedCustom = Number(customAmount);

    if (paidSoFar <= 0) {
        if (mode === 'full') {
            return { payable: total, stage: 'full', label: 'Full Deal Payment', remainingAfter: 0 };
        }
        if (mode === 'custom' && Number.isFinite(parsedCustom) && parsedCustom >= 1 && parsedCustom <= total) {
            const rounded = Number(parsedCustom.toFixed(2));
            const remAfter = Math.max(0, Number((total - rounded).toFixed(2)));
            return {
                payable: rounded,
                stage: remAfter <= 0 ? 'full' : 'advance',
                label: remAfter <= 0 ? 'Full Deal Payment' : 'Advance Booking Payment',
                remainingAfter: remAfter
            };
        }
        const adv = Math.min(total, Math.max(1, Number(deal.advanceAmount || total)));
        const remAfter = Math.max(0, Number((total - adv).toFixed(2)));
        return {
            payable: adv,
            stage: remAfter <= 0 ? 'full' : 'advance',
            label: remAfter <= 0 ? 'Full Deal Payment' : 'Advance Booking Payment',
            remainingAfter: remAfter
        };
    }

    if (mode === 'custom' && Number.isFinite(parsedCustom) && parsedCustom >= 1 && parsedCustom <= remaining) {
        const rounded = Number(parsedCustom.toFixed(2));
        const remAfter = Math.max(0, Number((remaining - rounded).toFixed(2)));
        return {
            payable: rounded,
            stage: remAfter <= 0 ? 'balance' : 'advance',
            label: remAfter <= 0 ? 'Final Balance Payment' : 'Milestone Payment',
            remainingAfter: remAfter
        };
    }

    return {
        payable: remaining,
        stage: 'balance',
        label: 'Remaining Balance Payment',
        remainingAfter: 0
    };
}

async function createUniqueCustomDeal({
    title,
    clientName = '',
    clientEmail = '',
    clientPhone = '',
    notes = '',
    totalAmount,
    advanceAmount,
    currency = 'INR',
    linkedOrderId = '',
    createdBy = 'Client Self-Split'
}) {
    let token = generateDealToken();
    for (let i = 0; i < 6; i++) {
        if (!(await CustomDeal.exists({ token }))) break;
        token = generateDealToken();
    }
    const cleanTotal = Number(Number(totalAmount || 0).toFixed(2));
    const cleanAdvance = Math.min(cleanTotal, Math.max(1, Number(Number(advanceAmount || cleanTotal).toFixed(2))));
    return CustomDeal.create({
        token,
        title: String(title || 'Custom Split Order').trim(),
        clientName: String(clientName || '').trim(),
        clientEmail: String(clientEmail || '').trim().toLowerCase(),
        clientPhone: String(clientPhone || '').trim(),
        notes: String(notes || '').trim(),
        totalAmount: cleanTotal,
        advanceAmount: cleanAdvance,
        paidAmount: 0,
        remainingAmount: cleanTotal,
        currency: String(currency || 'INR').toUpperCase() === 'USD' ? 'USD' : 'INR',
        allowFullToggle: true,
        linkedOrderId: String(linkedOrderId || '').trim(),
        status: 'Active',
        createdBy
    });
}

async function applyDealInstallmentSettlement({
    deal,
    installmentAmount,
    paymentMethod = 'Online',
    paymentId = '',
    label = '',
    stage = 'advance',
    upiDiscountApplied = 0,
    orderPayload = null
}) {
    if (!deal) return null;
    const paidDelta = Math.max(0, Number(Number(installmentAmount || 0).toFixed(2)));
    const discDelta = Math.max(0, Number(Number(upiDiscountApplied || 0).toFixed(2)));
    const baseTotal = Number(deal.totalAmount || 0);
    const prevDealPaid = Number(deal.paidAmount || 0);
    const total = Math.max(prevDealPaid + paidDelta, Number((baseTotal - discDelta).toFixed(2)));
    const nextDealPaid = Math.min(total, Number((prevDealPaid + paidDelta).toFixed(2)));
    const nextDealRemaining = Math.max(0, Number((total - nextDealPaid).toFixed(2)));
    const sym = deal.currency === 'USD' ? '$' : '₹';
    const isNowFull = nextDealRemaining <= 0;

    let orderDoc = deal.linkedOrderId ? await Order.findOne({ orderId: deal.linkedOrderId }) : null;
    const historyEntry = {
        label: label || (isNowFull ? (prevDealPaid > 0 ? 'Final Balance Payment' : 'Full Deal Payment') : 'Advance Booking Payment'),
        amount: paidDelta,
        paymentMethod,
        paymentId,
        status: 'Paid',
        paidAt: new Date()
    };

    if (orderDoc) {
        const prevOrderTotal = Number(orderDoc.totalProjectAmount || baseTotal);
        const prevOrderPaid = Number(orderDoc.paidAmount || 0);
        const orderTotal = Math.max(prevOrderPaid + paidDelta, Number((prevOrderTotal - discDelta).toFixed(2)));
        const nextOrderPaid = Math.min(orderTotal, Number((prevOrderPaid + paidDelta).toFixed(2)));
        const nextOrderRem = Math.max(0, Number((orderTotal - nextOrderPaid).toFixed(2)));
        orderDoc.dealToken = deal.token;
        orderDoc.totalProjectAmount = orderTotal;
        orderDoc.paidAmount = nextOrderPaid;
        orderDoc.remainingAmount = nextOrderRem;
        orderDoc.orderAmount = nextOrderPaid;
        orderDoc.finalAmount = nextOrderPaid;
        orderDoc.price = `${sym}${nextOrderPaid}`;
        if (discDelta > 0) {
            orderDoc.upiDiscountAmount = Number((Number(orderDoc.upiDiscountAmount || 0) + discDelta).toFixed(2));
        }
        orderDoc.paymentStatus = nextOrderRem <= 0 ? 'Paid' : 'Partially Paid';
        orderDoc.paymentStage = nextOrderRem <= 0 ? 'balance' : 'advance';
        if (paymentId) orderDoc.paymentId = paymentId;
        if (paymentMethod) orderDoc.paymentMethod = paymentMethod;
        orderDoc.pendingBalancePayment = null;
        orderDoc.paymentHistory = [...(Array.isArray(orderDoc.paymentHistory) ? orderDoc.paymentHistory : []), historyEntry];
        if (!orderDoc.workStatus || ['pending', 'cancelled', 'pending verification'].includes(String(orderDoc.workStatus).toLowerCase())) {
            orderDoc.workStatus = 'Work Pending';
            orderDoc.status = 'Work Pending';
        }
        await orderDoc.save();
    } else if (orderPayload) {
        orderDoc = new Order({
            ...orderPayload,
            dealToken: deal.token,
            totalProjectAmount: total,
            paidAmount: nextDealPaid,
            remainingAmount: nextDealRemaining,
            orderAmount: nextDealPaid,
            finalAmount: nextDealPaid,
            price: `${sym}${nextDealPaid}`,
            upiDiscountAmount: discDelta > 0 ? discDelta : Number(orderPayload.upiDiscountAmount || 0),
            paymentStatus: isNowFull ? (paymentMethod === 'Wallet' ? 'Paid via Wallet' : 'Paid') : 'Partially Paid',
            paymentStage: stage || (isNowFull ? 'full' : 'advance'),
            paymentMethod,
            paymentId,
            paymentHistory: [historyEntry]
        });
        await orderDoc.save();
        deal.linkedOrderId = orderDoc.orderId;
    }

    deal.totalAmount = total;
    deal.paidAmount = nextDealPaid;
    deal.remainingAmount = nextDealRemaining;
    deal.status = isNowFull ? 'Paid' : 'Partially Paid';
    deal.milestones = [
        ...(Array.isArray(deal.milestones) ? deal.milestones : []),
        {
            orderId: orderDoc ? orderDoc.orderId : deal.linkedOrderId,
            ...historyEntry
        }
    ];
    await deal.save();

    return { deal, order: orderDoc };
}

async function saveOrderDocument(orderData = {}) {
    const order = new Order(orderData);
    if (mongoose.connection.readyState === 1) {
        await order.save();
        if (order.orderType === 'smm' && /^paid/i.test(String(order.paymentStatus || '')) && typeof tryAutoForwardSmmOrderToProvider === 'function') {
            tryAutoForwardSmmOrderToProvider(order).catch(() => { });
        }
    }
    return order;
}

async function createFreeCheckoutOrder({
    userId = null,
    orderDetails = {},
    orderType = 'agency',
    resolvedServiceId = '',
    resolvedQuantity = 0,
    resolvedTargetLink = '',
    selectedVariantName = '',
    selectedVariantId = null,
    selectedCountry = '',
    selectedQuality = '',
    selectedSpeed = '',
    selectedRefill = '',
    selectedVariantBasePrice = 0,
    selectedVariantDiscountPercent = 0,
    selectedVariantDiscountAmount = 0,
    selectedVariantEffectivePrice = 0,
    isDripActive = false,
    runsVal = 1,
    intervalMins = 0,
    qtyPerRun = 0,
    remainingRunsVal = 0,
    nextRunTimestamp = null,
    resolvedOrderItems = [],
    currency = 'INR',
    couponPricing = null
} = {}) {
    const generatedOrderId = "#ORD-" + Math.floor(100000 + Math.random() * 900000);
    const normalizedCurrency = String(currency || orderDetails?.currency || 'INR').toUpperCase() === 'USD' ? 'USD' : 'INR';
    const zeroPriceLabel = normalizedCurrency === 'USD' ? '$0.00' : '₹0.00';
    const freePaymentId = `FREE-${Date.now()}`;

    let finalUserId = userId;
    const freeCustomerEmail = String(orderDetails?.email || '').toLowerCase().trim();
    const freeCustomerPhone = String(orderDetails?.phone || '').trim();
    const freeCustomerName = String(orderDetails?.customerName || 'Customer').trim();
    if (!finalUserId && (freeCustomerEmail || freeCustomerPhone)) {
        try {
            const orSearch = [];
            if (freeCustomerEmail) orSearch.push({ email: freeCustomerEmail });
            const cleanPhone = freeCustomerPhone.replace(/\D/g, '');
            if (cleanPhone.length >= 10) orSearch.push({ phone: new RegExp(cleanPhone.slice(-10) + '$') });
            if (orSearch.length > 0) {
                const u = await User.findOne({ $or: orSearch }).select('_id').lean();
                if (u) finalUserId = u._id;
            }
        } catch (_e) { }
    }

    const newOrder = await saveOrderDocument({
        orderId: generatedOrderId,
        paymentId: freePaymentId,
        paymentStatus: 'Paid',
        paymentMethod: '100% Discount / Free',
        workStatus: 'Work Pending',
        status: 'Work Pending',
        userId: finalUserId,
        ...orderDetails,
        customerName: freeCustomerName,
        email: freeCustomerEmail,
        phone: freeCustomerPhone,
        package: orderDetails?.package || (orderType === 'smm' ? (selectedVariantName || 'SMM Service') : 'Service Package'),
        price: zeroPriceLabel,
        orderAmount: 0,
        finalAmount: 0,
        orderItems: resolvedOrderItems,
        orderType,
        serviceId: resolvedServiceId,
        quantity: resolvedQuantity,
        targetLink: resolvedTargetLink,
        instaLink: resolvedTargetLink || orderDetails?.instaLink || '',
        selectedVariantName,
        selectedVariantId,
        selectedCountry,
        selectedQuality,
        selectedSpeed,
        selectedRefill,
        selectedVariantBasePrice,
        selectedVariantDiscountPercent,
        selectedVariantDiscountAmount,
        selectedVariantEffectivePrice,
        isDripFeed: isDripActive,
        runs: runsVal,
        interval: intervalMins,
        quantityPerRun: qtyPerRun,
        remainingRuns: remainingRunsVal,
        nextRunAt: nextRunTimestamp,
        extraInput: orderDetails?.extraInput || '',
        extraInputType: orderDetails?.extraInputType || 'none',
        couponCode: couponPricing?.coupon?.code || orderDetails?.couponCode || '',
        couponModule: couponPricing?.module || orderDetails?.couponModule || '',
        couponDiscountAmount: couponPricing?.discountAmount || orderDetails?.couponDiscountAmount || 0,
        couponFinalTotal: 0,
        date: new Date().toLocaleString()
    });

    return newOrder;
}

const couponSchema = new mongoose.Schema({
    code: { type: String, required: true, unique: true, trim: true },
    discountType: { type: String, enum: ['percent', 'fixed'], default: 'percent' },
    discountValue: { type: Number, required: true, default: 0 },
    maxDiscountAmount: { type: Number, default: 0 },
    minOrderValue: { type: Number, default: 0 },
    applicableModules: { type: [String], default: ['all'] },
    usageLimit: { type: Number, default: 0 },
    usageCount: { type: Number, default: 0 },
    expiryDate: { type: Date, default: null },
    isGlobal: { type: Boolean, default: true },
    isGlobalUser: { type: Boolean, default: true },
    allowedUsers: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }], default: [] },
    isActive: { type: Boolean, default: true },
    expiresAt: { type: Date, default: null }
}, { timestamps: true });

couponSchema.pre('save', function (next) {
    if (this.code) {
        this.code = String(this.code).trim().toUpperCase();
    }
    this.discountType = trimSmmText(this.discountType).toLowerCase() === 'fixed' ? 'fixed' : 'percent';
    this.discountValue = normalizeCouponAmount(this.discountValue, 0);
    this.maxDiscountAmount = normalizeCouponAmount(this.maxDiscountAmount, 0);
    this.minOrderValue = normalizeCouponAmount(this.minOrderValue, 0);
    this.usageLimit = normalizeCouponLimit(this.usageLimit, 0);
    this.usageCount = normalizeCouponLimit(this.usageCount, 0);
    this.applicableModules = normalizeCouponModules(this.applicableModules, { defaultToAll: true });
    const expiryDate = normalizeCouponExpiryDate(this.expiryDate || this.expiresAt);
    this.expiryDate = expiryDate;
    this.expiresAt = expiryDate;
    this.isGlobal = Array.isArray(this.applicableModules) && this.applicableModules.includes('all');
    this.isGlobalUser = !Array.isArray(this.allowedUsers) || this.allowedUsers.length === 0;
    next();
});

const Coupon = mongoose.models.Coupon || mongoose.model('Coupon', couponSchema);

function normalizeCouponAmount(value, fallback = 0) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) {
        return fallback;
    }
    return Number(parsed.toFixed(2));
}

function normalizeCouponLimit(value, fallback = 0) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) {
        return fallback;
    }
    return Math.floor(parsed);
}

function normalizeCouponModuleKey(value) {
    const normalized = trimSmmText(value).toLowerCase().replace(/\s+/g, '_').replace(/-+/g, '_');
    if (!normalized) return '';
    if (['all', 'any', 'global'].includes(normalized)) return 'all';
    if (['smm', 'social', 'social_media', 'socialmedia'].includes(normalized)) return 'smm';
    if (['seo', 'search', 'search_engine_optimization', 'search_engine_optimisation'].includes(normalized)) return 'seo';
    if (['web', 'web_design', 'webdesign', 'website', 'general', 'agency', 'cart'].includes(normalized)) return 'web_design';
    return normalized;
}

function normalizeCouponModules(values = [], { defaultToAll = false } = {}) {
    const rawValues = Array.isArray(values) ? values : (values ? [values] : []);
    const normalized = [...new Set(rawValues.map((value) => normalizeCouponModuleKey(value)).filter(Boolean))];

    if (normalized.includes('all')) {
        return ['all'];
    }

    if (normalized.length > 0) {
        return normalized;
    }

    return defaultToAll ? ['all'] : [];
}

function normalizeCouponExpiryDate(value) {
    const rawValue = trimSmmText(value);
    if (!rawValue) return null;

    if (/^\d{4}-\d{2}-\d{2}$/.test(rawValue)) {
        const [year, month, day] = rawValue.split('-').map(Number);
        const date = new Date(year, month - 1, day, 23, 59, 59, 999);
        return Number.isNaN(date.getTime()) ? null : date;
    }

    const date = new Date(rawValue);
    return Number.isNaN(date.getTime()) ? null : date;
}

function couponAppliesToModule(coupon = {}, moduleName = '') {
    const applicableModules = normalizeCouponModules(coupon.applicableModules, { defaultToAll: false });
    if (!Array.isArray(applicableModules) || applicableModules.length === 0) {
        return true;
    }

    if (applicableModules.includes('all')) {
        return true;
    }

    const requestedModule = normalizeCouponModuleKey(moduleName);
    if (!requestedModule) {
        return true;
    }

    return applicableModules.includes(requestedModule);
}

async function incrementCouponUsageByCode(code) {
    const normalizedCode = normalizeCouponCode(code);
    if (!normalizedCode) {
        return;
    }

    await Coupon.updateOne(
        { code: new RegExp(`^${escapeRegex(normalizedCode)}$`, 'i') },
        { $inc: { usageCount: 1 } }
    );
}

function formatCouponAdminResponse(coupon = {}) {
    const expiryDate = normalizeCouponExpiryDate(coupon.expiryDate || coupon.expiresAt);
    const applicableModules = normalizeCouponModules(coupon.applicableModules, {
        defaultToAll: coupon.isGlobal !== false
    });
    const allowedUsers = Array.isArray(coupon.allowedUsers) ? coupon.allowedUsers : [];
    const isGlobalUser = typeof coupon.isGlobalUser === 'boolean' ? coupon.isGlobalUser : allowedUsers.length === 0;

    return {
        _id: coupon._id,
        code: coupon.code || '',
        discountType: trimSmmText(coupon.discountType).toLowerCase() === 'fixed' ? 'fixed' : 'percent',
        discountValue: normalizeCouponAmount(coupon.discountValue, 0),
        maxDiscountAmount: normalizeCouponAmount(coupon.maxDiscountAmount, 0),
        minOrderValue: normalizeCouponAmount(coupon.minOrderValue, 0),
        applicableModules,
        usageLimit: normalizeCouponLimit(coupon.usageLimit, 0),
        usageCount: normalizeCouponLimit(coupon.usageCount, 0),
        expiryDate: expiryDate ? expiryDate.toISOString() : null,
        expiresAt: expiryDate ? expiryDate.toISOString() : null,
        isGlobal: coupon.isGlobal !== false,
        isGlobalUser,
        allowedUsers,
        isActive: coupon.isActive !== false,
        createdAt: coupon.createdAt || null,
        updatedAt: coupon.updatedAt || null
    };
}
// --- Blog Schema (UPDATED WITH SEO) ---
const blogSchema = new mongoose.Schema({
    slug: String,
    image: String,
    date: { type: Date, default: Date.now },

    // 🟢 Naye SEO & Filter Fields
    category: { type: String, default: 'General' },
    status: { type: String, default: 'Published' },
    tags: String,
    metaTitle: String,   // <-- SEO Title
    metaDesc: String,    // <-- SEO Description

    // 🇬🇧 English Data
    title: String,
    content: String,

    // 😎 Hinglish Data
    titleHinglish: String,
    contentHinglish: String,

    // 🇮🇳 Hindi Data
    titleHindi: String,
    contentHindi: String,

    // 🌐 Cached Multi-Language Translations (zero-cost cache)
    sourceLanguage: { type: String, default: 'en' },
    translations: { type: mongoose.Schema.Types.Mixed, default: {} },

    // 📊 Analytics, AI Metadata & Social
    views: { type: Number, default: 0 },
    aiGenerated: { type: Boolean, default: false },
    socialCaption: { type: String, default: '' },
    lastRefreshedAt: { type: Date, default: null },

    // 🎯 Dynamic Bottom CTA Settings (AI or Admin Customizable)
    ctaMode: { type: String, enum: ['auto', 'custom', 'none'], default: 'auto' },
    ctaBadge: { type: String, default: '' },
    ctaHeading: { type: String, default: '' },
    ctaBody: { type: String, default: '' },
    ctaBtnLabel: { type: String, default: '' },
    ctaBtnHref: { type: String, default: '' },
    ctaShowWa: { type: Boolean, default: true }
});
const Blog = mongoose.model('Blog', blogSchema);
// --- Handover Certificate Schema ---
const handoverSchema = new mongoose.Schema({
    certId: { type: String, unique: true }, // VIBE-CERT-123456
    orderNumber: String,
    clientName: String,
    projectName: String,
    deliveryDate: Date,     // 🟢 Naya Add kiya
    supportDate: Date,      // 🟢 Naya Add kiya
    liveLink: String,       // 🟢 Naya Add kiya
    remarks: String,        // 🟢 Naya Add kiya
    dateGenerated: { type: Date, default: Date.now }
});
const Handover = mongoose.model('Handover', handoverSchema);

// ==========================================
// 🏖️ LEAVE SCHEMA (Add near other schemas)
// ==========================================
const leaveSchema = new mongoose.Schema({
    staffEmail: String,
    staffName: String,
    dateFrom: String,
    dateTo: String,
    reason: String,
    status: { type: String, default: 'Pending' }, // Pending, Approved, Rejected
    appliedOn: { type: Date, default: Date.now }
});
const Leave = mongoose.model('Leave', leaveSchema);

// ==========================================
// 🕒 ATTENDANCE SCHEMA
// ==========================================
const attendanceSchema = new mongoose.Schema({
    staffEmail: { type: String, required: true },
    staffName: { type: String, default: '' },
    empId: { type: String, default: '' },
    dateString: { type: String, required: true }, // YYYY-MM-DD (IST)
    checkInTime: { type: Date, default: null },
    checkOutTime: { type: Date, default: null },
    breaks: [{
        startTime: { type: Date, required: true },
        endTime: { type: Date, default: null }
    }],
    totalWorkingMs: { type: Number, default: 0 },
    approvalStatus: { type: String, enum: ['Unverified', 'Pending_Approval', 'Approved', 'Denied'], default: 'Unverified' },
    status: { type: String, default: 'Present' }, // Present | Absent | Leave
    date: { type: Date, default: Date.now }
});
attendanceSchema.index({ staffEmail: 1, dateString: 1 }, { unique: true });
const Attendance = mongoose.model('Attendance', attendanceSchema);

const documentApprovalSchema = new mongoose.Schema({
    staffEmail: { type: String, required: true },
    documentType: { type: String, enum: ['AttendanceReport', 'Payslip'], required: true },
    month: { type: Number, required: true },
    year: { type: Number, required: true },
    approvalStatus: { type: String, enum: ['Unverified', 'Pending_Approval', 'Approved', 'Denied'], default: 'Unverified' },
    requestedAt: { type: Date, default: null },
    approvedAt: { type: Date, default: null },
    approvedBy: { type: String, default: '' },
    date: { type: Date, default: Date.now }
});
documentApprovalSchema.index({ staffEmail: 1, documentType: 1, month: 1, year: 1 }, { unique: true });
const DocumentApproval = mongoose.model('DocumentApproval', documentApprovalSchema);

function getISTNow() {
    return new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
}

function formatDateYYYYMMDD(date) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

function getISTDateString(offsetDays = 0) {
    const d = getISTNow();
    d.setDate(d.getDate() + offsetDays);
    return formatDateYYYYMMDD(d);
}

function getOpenBreak(record) {
    if (!record || !Array.isArray(record.breaks) || !record.breaks.length) return null;
    const last = record.breaks[record.breaks.length - 1];
    if (last && last.startTime && !last.endTime) return last;
    return null;
}

function calculateAttendanceMetrics(record, nowDate = new Date()) {
    if (!record || !record.checkInTime) {
        return { totalSpanMs: 0, totalBreakMs: 0, netWorkingMs: 0 };
    }

    const end = record.checkOutTime ? new Date(record.checkOutTime) : nowDate;
    const start = new Date(record.checkInTime);
    const totalSpanMs = Math.max(0, end.getTime() - start.getTime());

    let totalBreakMs = 0;
    if (Array.isArray(record.breaks)) {
        record.breaks.forEach((b) => {
            if (!b || !b.startTime) return;
            const breakStart = new Date(b.startTime);
            const breakEnd = b.endTime ? new Date(b.endTime) : end;
            totalBreakMs += Math.max(0, breakEnd.getTime() - breakStart.getTime());
        });
    }

    const netWorkingMs = Math.max(0, totalSpanMs - totalBreakMs);
    return { totalSpanMs, totalBreakMs, netWorkingMs };
}

async function markAbsentForDate(dateString) {
    try {
        const allStaff = await Staff.find().select('email name empId').lean();
        if (!allStaff.length) return;

        const existing = await Attendance.find({ dateString }).select('staffEmail').lean();
        const existingSet = new Set(existing.map(r => r.staffEmail));

        // Fetch all approved leaves that overlap with this date
        const approvedLeaves = await Leave.find({
            status: 'Approved',
            dateFrom: { $lte: dateString },
            dateTo: { $gte: dateString }
        }).select('staffEmail').lean();
        const onLeaveSet = new Set(approvedLeaves.map(l => l.staffEmail));

        const bulkDocs = [];
        for (const staff of allStaff) {
            if (existingSet.has(staff.email)) continue;

            const isOnLeave = onLeaveSet.has(staff.email);
            bulkDocs.push({
                staffEmail: staff.email,
                staffName: staff.name || '',
                empId: staff.empId || '',
                dateString,
                status: isOnLeave ? 'Leave' : 'Absent',
                checkInTime: null,
                checkOutTime: null,
                breaks: [],
                totalWorkingMs: 0
            });
        }

        if (bulkDocs.length) {
            await Attendance.insertMany(bulkDocs, { ordered: false });
        }

        const leaveCount = bulkDocs.filter(d => d.status === 'Leave').length;
        const absentCount = bulkDocs.filter(d => d.status === 'Absent').length;
        console.log(`🕒 Attendance Job done for ${dateString} | absent: ${absentCount}, on-leave: ${leaveCount}`);
    } catch (e) {
        console.error('❌ Attendance Absent Job Error:', e.message);
    }
}

async function autoCheckoutForDate(dateString) {
    try {
        // Find all records that have a check-in but no check-out for this date
        const openRecords = await Attendance.find({
            dateString,
            checkInTime: { $ne: null },
            checkOutTime: null,
            status: 'Present'
        });

        if (!openRecords.length) {
            console.log(`⏰ Auto-Checkout: No open shifts found for ${dateString}.`);
            return;
        }

        // Build the 23:59:00 IST timestamp for this date
        const [year, month, day] = dateString.split('-').map(Number);
        const autoCheckoutTime = new Date(Date.UTC(year, month - 1, day, 18, 29, 0)); // 23:59 IST = 18:29 UTC

        let autoClosedCount = 0;
        for (const record of openRecords) {
            record.checkOutTime = autoCheckoutTime;

            // Close any open break
            if (Array.isArray(record.breaks) && record.breaks.length) {
                const lastBreak = record.breaks[record.breaks.length - 1];
                if (lastBreak && lastBreak.startTime && !lastBreak.endTime) {
                    lastBreak.endTime = autoCheckoutTime;
                }
            }

            // Calculate total working time
            const metrics = calculateAttendanceMetrics(record, autoCheckoutTime);
            record.totalWorkingMs = metrics.netWorkingMs;

            await record.save();
            autoClosedCount++;
        }

        console.log(`⏰ Auto-Checkout done for ${dateString} | auto-closed: ${autoClosedCount} shifts.`);
    } catch (e) {
        console.error('❌ Auto-Checkout Error:', e.message);
    }
}

function scheduleDailyAbsentJob() {
    const runJob = async () => {
        // At 00:05 IST, mark absent (or on-leave) for previous IST day.
        const targetDateString = getISTDateString(-1);
        await markAbsentForDate(targetDateString);
    };

    cron.schedule('5 0 * * *', runJob, { timezone: "Asia/Kolkata" });
    console.log('🗓️ Daily Absent Job scheduled (00:05 IST) using node-cron.');
}

function scheduleAutoCheckoutJob() {
    const runJob = async () => {
        // At 23:59 IST, auto-checkout any open shifts for today.
        const todayDateString = getISTDateString(0);
        await autoCheckoutForDate(todayDateString);
    };

    cron.schedule('59 23 * * *', runJob, { timezone: "Asia/Kolkata" });
    console.log('⏰ Auto-Checkout Job scheduled (23:59 IST) using node-cron.');
}

function scheduleMorningAttendanceReminder() {
    const runJob = async () => {
        try {
            const staffs = await Staff.find({ status: 'Active' });
            for (const staff of staffs) {
                if (staff.whatsappNumber) {
                    const alertMsg = `🌅 Good Morning ${staff.name || 'Team'}!\n\nPlease login to your dashboard and update your attendance for today.`;
                    let cleaned = staff.whatsappNumber.toString().replace(/\D/g, '');
                    if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
                    if (cleaned.length === 10) cleaned = '91' + cleaned;
                    whatsappApi.sendTextMessage(cleaned, alertMsg).catch(() => { });
                }
            }
        } catch (e) { console.error('Morning Reminder Error', e); }
    };

    cron.schedule('0 10 * * *', runJob, { timezone: "Asia/Kolkata" });
    console.log('⏰ Morning Attendance Reminder scheduled (10:00 IST) using node-cron.');
}

function scheduleEveningAbsenceAlert() {
    const runJob = async () => {
        try {
            const todayStr = getISTDateString(0);
            const staffs = await Staff.find({ status: 'Active' });
            for (const staff of staffs) {
                const record = await Attendance.findOne({ staffEmail: staff.email, dateString: todayStr });
                if (!record || (record.status !== 'Present' && record.status !== 'Half Day')) {
                    if (staff.whatsappNumber) {
                        const alertMsg = `⚠️ Attendance Alert\n\nHey ${staff.name || 'Team'}, you have not updated your attendance today, so you are marked absent.`;
                        let cleaned = staff.whatsappNumber.toString().replace(/\D/g, '');
                        if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
                        if (cleaned.length === 10) cleaned = '91' + cleaned;
                        whatsappApi.sendTextMessage(cleaned, alertMsg).catch(() => { });
                    }
                }
            }
        } catch (e) { console.error('Evening Absence Alert Error', e); }
    };

    cron.schedule('0 22 * * *', runJob, { timezone: "Asia/Kolkata" });
    console.log('⏰ Evening Absence Alert scheduled (22:00 IST) using node-cron.');
}

// ==========================================
// 🎧 HELPDESK TICKETING SCHEMA
// ==========================================
const ticketSchema = new mongoose.Schema({
    ticketNumber: { type: String, default: '' },
    clientEmail: String,
    clientName: String,
    subject: String,
    issue: String,
    status: { type: String, default: 'Open' }, // Open, In Progress, Resolved, Closed
    replies: [{
        sender: String,
        message: String,
        text: String,
        date: { type: Date, default: Date.now },
        createdAt: { type: Date, default: Date.now }
    }],
    orderId: { type: String, default: '' },
    category: { type: String, default: '' },
    subcategory: { type: String, default: '' },
    actionRequired: { type: String, default: '' },
    chatActive: { type: Boolean, default: false },
    isLiveChat: { type: Boolean, default: false },
    offlineQuery: { type: Boolean, default: false },
    date: { type: Date, default: Date.now }
});

// Auto-generate a unique ticket number before first save
ticketSchema.pre('save', function (next) {
    if (!this.ticketNumber) {
        const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
        let suffix = '';
        for (let i = 0; i < 6; i++) suffix += chars.charAt(Math.floor(Math.random() * chars.length));
        this.ticketNumber = '#TCK-' + suffix;
    }
    next();
});

const Ticket = mongoose.model('Ticket', ticketSchema);

// ==========================================
// 🏢 STAFF INTERNAL TICKET SCHEMA
// ==========================================
const staffTicketSchema = new mongoose.Schema({
    staffEmail: { type: String, required: true },
    staffName: { type: String, default: 'Staff' },
    category: { type: String, default: 'General' }, // IT Support, HR, Accounts, General
    subject: { type: String, required: true },
    issue: { type: String, required: true },
    status: { type: String, default: 'Open' }, // Open, In Progress, Resolved
    priority: { type: String, default: 'Normal' }, // Normal, Urgent
    replies: [{
        sender: String,
        message: String,
        date: { type: Date, default: Date.now }
    }],
    date: { type: Date, default: Date.now }
});
const StaffTicket = mongoose.model('StaffTicket', staffTicketSchema);

// ==========================================
// 💰 EXPENSE TRACKER SCHEMA (Admin Only)
// ==========================================
const expenseSchema = new mongoose.Schema({
    title: String,
    amount: Number,
    category: { type: String, default: 'General' }, // Ads, Server, Salaries, Tools, General
    transactionType: { type: String, default: 'EXPENSE' },
    financeTransactionId: { type: mongoose.Schema.Types.ObjectId, ref: 'FinancialTransaction', default: null },
    date: { type: Date, default: Date.now }
});
const Expense = mongoose.model('Expense', expenseSchema);

const financialTransactionSchema = new mongoose.Schema({
    title: String,
    amount: { type: Number, default: 0 },
    type: { type: String, enum: ['SALARY', 'EXPENSE', 'INCOME'], required: true, index: true },
    kind: { type: String, enum: ['credit', 'debit'], default: 'debit' },
    category: { type: String, default: '' },
    source: { type: String, default: '' },
    meta: { type: String, default: '' },
    notes: { type: String, default: '' },
    staffName: { type: String, default: '' },
    staffEmail: { type: String, default: '' },
    staffEmpId: { type: String, default: '' },
    payoutRequestId: { type: mongoose.Schema.Types.ObjectId, ref: 'Payout', default: null, index: true },
    expenseId: { type: mongoose.Schema.Types.ObjectId, ref: 'Expense', default: null },
    date: { type: Date, default: Date.now }
});
const FinancialTransaction = mongoose.model('FinancialTransaction', financialTransactionSchema);

// ==========================================
// 💸 WALLET TRANSACTION SCHEMA (Phase 1)
// ==========================================
const transactionSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, enum: ['Credit', 'Debit'], required: true },
    amount: { type: Number, required: true },
    description: { type: String, required: true },
    transactionId: { type: String },
    status: { type: String, enum: ['Success', 'Pending', 'Failed', 'Refunded'], default: 'Success' }
}, {
    timestamps: true
});
transactionSchema.index({ userId: 1, createdAt: -1 });
transactionSchema.index({ transactionId: 1 });
const Transaction = mongoose.model('Transaction', transactionSchema);

// ==========================================
// 📚 RESOURCE HUB SCHEMA (Knowledge Base)
// ==========================================
const resourceSchema = new mongoose.Schema({
    title: String,
    type: { type: String, default: 'link' }, // link, text, pdf
    content: String, // URL for link/pdf, text content for text
    date: { type: Date, default: Date.now }
});
const Resource = mongoose.model('Resource', resourceSchema);

// ==========================================
// ==========================================
// 🎬 VIDEO MEETING SCHEMA (JaaS by 8x8)
// ==========================================
const meetingSchema = new mongoose.Schema({
    topic: String,
    roomName: String,      // JaaS format: vpaas-magic-cookie-APP_ID/RoomName
    scheduledTime: Date,
    status: { type: String, default: 'Scheduled' }, // Scheduled, Live, Ended
    createdBy: { type: String, default: 'Admin' },
    password: { type: String, default: '' }, // 🔒 NAYA: Optional Password
    date: { type: Date, default: Date.now }
});
const Meeting = mongoose.model('Meeting', meetingSchema);

// ==========================================
// 🚀 NEW APIs FOR SELF-LEAD & LEAVES
// ==========================================

// 🧠 AI LEAD SCORING FUNCTION (Gemini 3.1 Flash Lite + Gemma 4 fallback)
async function scoreLeadWithAI(taskId, taskData) {
    try {
        const API_KEY = process.env.GEMINI_API_KEY;
        const GROQ_KEY = process.env.GROQ_API_KEY;
        if (!API_KEY && !GROQ_KEY) return;

        const prompt = `You are a lead scoring AI for a digital marketing agency. Analyze this lead and respond with ONLY one of these exact tags: 🔥 Hot, 🟡 Warm, ❄️ Cold

Lead Details:
- Client Name: ${taskData.clientName || 'Unknown'}
- Service Pitched: ${taskData.servicePitch || 'Not specified'}
- Client Type: ${taskData.clientType || 'Not specified'}
- Notes: ${taskData.notes || 'None'}
- Contact Number: ${taskData.contactNumber ? 'Provided' : 'Not provided'}

Rules:
- 🔥 Hot = Client shows strong intent, has budget, needs service urgently
- 🟡 Warm = Some interest, might convert with follow-up
- ❄️ Cold = Low interest, vague requirement, unlikely to convert soon

Respond with ONLY the tag (e.g. "🔥 Hot"). Nothing else.`;

        let rawScore = '';
        for (const modelId of ['gemini-3.1-flash-lite-preview', 'gemma-4-31b-it']) {
            if (!API_KEY) break;
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 12000);
            try {
                const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${API_KEY}`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{ role: 'user', parts: [{ text: prompt }] }]
                    }),
                    signal: controller.signal
                });
                const data = await response.json();
                if (response.ok && !data.error) {
                    rawScore = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
                    if (rawScore) break;
                }
            } catch (_modelErr) {
                // Fall through to next model
            } finally {
                clearTimeout(timeoutId);
            }
        }

        if (!rawScore && GROQ_KEY) {
            const controller = new AbortController();
            const timeoutId = setTimeout(() => controller.abort(), 10000);
            try {
                const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${GROQ_KEY}`
                    },
                    body: JSON.stringify({
                        model: 'openai/gpt-oss-20b',
                        messages: [{ role: 'user', content: prompt }],
                        max_tokens: 120
                    }),
                    signal: controller.signal
                });
                const data = await res.json();
                if (res.ok && !data.error) {
                    rawScore = data.choices?.[0]?.message?.content?.trim() || '';
                }
            } finally {
                clearTimeout(timeoutId);
            }
        }

        let score = rawScore;

        // Sanitize: only keep valid scores
        if (score.includes('Hot')) score = '🔥 Hot';
        else if (score.includes('Warm')) score = '🟡 Warm';
        else if (score.includes('Cold')) score = '❄️ Cold';
        else score = '🟡 Warm'; // Default to Warm if AI response is unclear

        await Task.findByIdAndUpdate(taskId, { aiScore: score });
        console.log(`🧠 AI scored lead "${taskData.clientName}" as: ${score}`);
    } catch (err) {
        console.log('⚠️ AI scoring failed (non-critical):', err.message);
    }
}

// 1. Staff khud ki Lead add karega
app.post('/api/staff/add-lead', async (req, res) => {
    try {
        const { clientName, contactNumber, servicePitch, email } = req.body;
        const newTask = new Task({
            clientName,
            contactNumber,
            servicePitch,
            assignedTo: email, // Staff ne khud ko assign kiya
            status: 'pending',
            notes: 'Self-Generated Lead' // 👈 Admin ko pata chal jayega ki ye khud laya hai
        });
        await newTask.save();

        // 🧠 AI Lead Scoring (Background - Non-blocking)
        scoreLeadWithAI(newTask._id, newTask);

        res.json({ success: true, message: "Lead added successfully! 🚀" });
    } catch (e) { res.status(500).json({ success: false, error: "Failed to add lead" }); }
});

// 2. Staff Leave Apply karega
app.post('/api/staff/apply-leave', async (req, res) => {
    try {
        const { email, name, dateFrom, dateTo, reason } = req.body;
        const newLeave = new Leave({ staffEmail: email, staffName: name, dateFrom, dateTo, reason });
        await newLeave.save();

        // 🟢 REAL-TIME: Notify Admin
        io.to('Admin').emit('new_leave_request');

        res.json({ success: true, message: "Leave application submitted! 🏖️" });
    } catch (e) { res.status(500).json({ success: false }); }
});

// 3. Staff apni Leaves dekhega
app.post('/api/staff/my-leaves', async (req, res) => {
    try {
        const leaves = await Leave.find({ staffEmail: req.body.email }).sort({ appliedOn: -1 });
        res.json({ success: true, leaves });
    } catch (e) { res.status(500).json({ success: false }); }
});

// 4. Admin saari Leaves dekhega
app.get('/api/admin/leaves', checkAuth, async (req, res) => {
    try {
        const leaves = await Leave.find().sort({ appliedOn: -1 });
        res.json({ success: true, leaves });
    } catch (e) { res.status(500).json({ success: false }); }
});

// 5. Admin Leave Approve/Reject karega
app.post('/api/admin/update-leave', checkAuth, async (req, res) => {
    try {
        const { leaveId, status } = req.body;
        const leave = await Leave.findByIdAndUpdate(leaveId, { status }, { new: true });

        // 🟢 REAL-TIME: Notify Staff
        io.to(leave.staffEmail).emit('leave_status_updated', { status });

        res.json({ success: true, message: `Leave ${status}! ✅` });
    } catch (e) { res.status(500).json({ success: false }); }
});
// ==========================================
// 🏢 STAFF CRM & TASK MANAGEMENT SCHEMAS
// ==========================================


// 1. Staff Schema (Staff Login Ke Liye)
const staffSchema = new mongoose.Schema({
    empId: { type: String, unique: true },
    qrCodeString: { type: String, default: '' },
    name: String,
    email: { type: String, unique: true, required: true },
    password: { type: String, required: true },
    role: { type: String, default: 'Sales Executive' },
    profilePhoto: { type: String, default: '' },
    resetOtp: String,
    resetOtpExpiry: Date,
    otpRequestCount: { type: Number, default: 0 },
    otpWindowStart: Date,

    totalEarnings: { type: Number, default: 0 },
    pendingPayout: { type: Number, default: 0 },
    monthlyTarget: { type: Number, default: 50000 }, // 🟢 NAYA: Default 50k target set kiya hai
    joiningDate: { type: Date, default: null },
    // 🟢 NAYA: Duty Status Tracker
    isOnline: { type: Boolean, default: false },
    isMuted: { type: Boolean, default: false },
    lastActive: { type: Date, default: Date.now },

    date: { type: Date, default: Date.now },
    whatsappNumber: { type: String, default: '' },
    notificationPreferences: [{
        type: String,
        enum: ['NEW_LEAD', 'ORDER_CREATED', 'DAILY_ATTENDANCE', 'SYSTEM_ALERTS']
    }]
});
const Staff = mongoose.model('Staff', staffSchema);

const systemSettingsSchema = new mongoose.Schema({
    isWhatsAppEnabled: { type: Boolean, default: false },
    updatedAt: { type: Date, default: Date.now }
});
const SystemSettings = mongoose.model('SystemSettings', systemSettingsSchema);

const whatsappGroupSchema = new mongoose.Schema({
    groupId: { type: String, required: true, unique: true }, // The JID from Baileys
    groupName: { type: String, required: true },
    notificationPreferences: [{
        type: String,
        enum: ['NEW_LEAD', 'ORDER_CREATED', 'DAILY_ATTENDANCE', 'SYSTEM_ALERTS']
    }],
    isActive: { type: Boolean, default: true }
});
const WhatsAppGroup = mongoose.model('WhatsAppGroup', whatsappGroupSchema);

const whatsappContactSchema = new mongoose.Schema({
    name: { type: String, required: true },
    phoneNumber: { type: String, required: true, unique: true },
    notificationPreferences: [{
        type: String,
        enum: ['NEW_LEAD', 'ORDER_CREATED', 'DAILY_ATTENDANCE', 'SYSTEM_ALERTS']
    }],
    isActive: { type: Boolean, default: true }
});
const WhatsAppContact = mongoose.model('WhatsAppContact', whatsappContactSchema);
scheduleDailyAbsentJob();
scheduleAutoCheckoutJob();
scheduleMorningAttendanceReminder();
scheduleEveningAbsenceAlert();
// 2. Task/Lead Schema (Calling Data Ke Liye)
const taskSchema = new mongoose.Schema({
    clientName: String,
    clientType: String,      // e.g. "Instagram Page", "Local Shop"
    contactNumber: String,
    servicePitch: String,    // e.g. "Growth Package"
    status: { type: String, default: 'pending' }, // pending, interested, not-answering, call-back, rejected
    notes: { type: String, default: '' },         // Staff ka feedback
    assignedTo: String,      // Kis staff ko diya (Staff ka Email)
    dateAssigned: { type: Date, default: Date.now },
    aiScore: { type: String, default: '' } // 🧠 AI Lead Score: 🔥 Hot, 🟡 Warm, ❄️ Cold
});
const Task = mongoose.model('Task', taskSchema);

const staffBountyTaskSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true },
    description: { type: String, default: '', trim: true },
    assignedStaffEmail: { type: String, required: true, trim: true, lowercase: true },
    bountyAmount: { type: Number, required: true, min: 0 },
    status: {
        type: String,
        enum: ['Assigned', 'Submitted', 'Revision', 'Approved'],
        default: 'Assigned'
    },
    submissionLink: { type: String, default: '', trim: true },
    adminFeedback: { type: String, default: '', trim: true },
    approvedAt: { type: Date, default: null }
}, { timestamps: true });
const StaffBountyTask = mongoose.model('StaffBountyTask', staffBountyTaskSchema);

// ==========================================
// 💬 TEAM CHAT SCHEMAS
// ==========================================
const chatSchema = new mongoose.Schema({
    senderName: String,
    senderEmail: String,
    role: String, // 'Admin' ya 'Staff'
    message: String,
    profilePhoto: String,
    fileUrl: String,      // ☁️ Cloud URL (ImgBB for images, Cloudinary for PDFs)
    fileType: String,     // 'image' or 'pdf'
    fileName: String,     // Original filename (for PDF downloads)
    replyTo: {
        messageId: { type: mongoose.Schema.Types.ObjectId, ref: 'Chat', default: null },
        senderName: { type: String, default: '' },
        previewText: { type: String, default: '' }
    },
    isPinned: { type: Boolean, default: false },
    pinnedAt: { type: Date, default: null },
    date: { type: Date, default: Date.now }
});
const Chat = mongoose.model('Chat', chatSchema);

// Global Settings (Chat on/off karne ke liye)
const settingsSchema = new mongoose.Schema({
    isChatBlocked: { type: Boolean, default: false }
});
const AppSettings = mongoose.model('AppSettings', settingsSchema);

// Global Site Settings (announcement banner, compliance & privacy modes)
const siteSettingsSchema = new mongoose.Schema({
    normalBannerText: { type: String, default: '' },
    isNormalActive: { type: Boolean, default: false },
    smmBannerText: { type: String, default: '' },
    isSmmActive: { type: Boolean, default: false },
    isSmmEnabled: { type: Boolean, default: true },
    hideOwnerName: { type: Boolean, default: false },
    aboutPageMode: { type: String, enum: ['real', 'fake'], default: 'real' },
    blogBrandingEnabled: { type: Boolean, default: false },
    blogBrandName: { type: String, default: 'stublogs' },
    blogAuthorName: { type: String, default: 'StuBlogs Team' }
}, { timestamps: true });
const SiteSettings = mongoose.models.SiteSettings || mongoose.model('SiteSettings', siteSettingsSchema);

// Legal Pages CMS Schema
const legalPageSchema = new mongoose.Schema({
    pageSlug: { type: String, required: true, unique: true },
    content: { type: String, default: '' },
}, { timestamps: true });
const LegalPage = mongoose.models.LegalPage || mongoose.model('LegalPage', legalPageSchema);

// AI Auto Blog Poster Config & Run History Schema
const autoBlogConfigSchema = new mongoose.Schema({
    enabled: { type: Boolean, default: false },
    intervalMinutes: { type: Number, default: 1440 },
    defaultCategory: { type: String, default: 'Digital Marketing' },
    scheduleCategories: { type: [String], default: ['Digital Marketing'] },
    categoryRotationMode: { type: String, enum: ['round_robin', 'random', 'auto_match'], default: 'round_robin' },
    categoryCursor: { type: Number, default: 0 },
    defaultStatus: { type: String, enum: ['Published', 'Draft'], default: 'Published' },
    defaultLength: { type: String, default: 'medium' },
    defaultCustomWords: { type: Number, default: 1000 },
    defaultInlineImages: { type: Boolean, default: true },
    defaultInlineImageCount: { type: Number, default: 2 },
    defaultUseLiveResearch: { type: Boolean, default: true },
    defaultMirrorImages: { type: Boolean, default: true },
    defaultTone: { type: String, default: 'editorial' },
    defaultNotes: { type: String, default: '' },
    activeWindowEnabled: { type: Boolean, default: false },
    activeStartHour: { type: Number, default: 9 },
    activeEndHour: { type: Number, default: 22 },
    whatsappAlertsEnabled: { type: Boolean, default: false },
    whatsappAlertNumber: { type: String, default: '' },
    nichePrompt: { type: String, default: 'Digital Marketing, SEO, Social Media Growth, Web Development, and Online Business Tips' },
    topicQueue: { type: [String], default: [] },
    nextRunAt: { type: Date, default: null },
    lastRunAt: { type: Date, default: null },
    lastStatus: { type: String, default: '' },
    lastError: { type: String, default: '' },
    history: {
        type: [{
            topic: String,
            title: String,
            slug: String,
            blogId: String,
            category: String,
            image: String,
            inlineImageCount: Number,
            status: String,
            outcome: { type: String, default: 'success' },
            errorMessage: String,
            source: String,
            writerModel: String,
            verifierModel: String,
            verificationNotes: String,
            researchProvider: String,
            lengthLabel: String,
            wordCount: Number,
            socialCaption: String,
            durationMs: Number,
            executionSteps: {
                type: [{
                    stage: String,
                    actor: String,
                    status: String,
                    durationMs: Number,
                    summary: String,
                    responsePreview: String
                }],
                default: []
            },
            createdAt: { type: Date, default: Date.now }
        }],
        default: []
    }
}, { timestamps: true });
const AutoBlogConfig = mongoose.models.AutoBlogConfig || mongoose.model('AutoBlogConfig', autoBlogConfigSchema);

async function getOrCreateAutoBlogConfig() {
    return AutoBlogConfig.findOneAndUpdate(
        {},
        {
            $setOnInsert: {
                enabled: false,
                intervalMinutes: 1440,
                defaultCategory: 'Digital Marketing',
                scheduleCategories: ['Digital Marketing'],
                categoryRotationMode: 'round_robin',
                categoryCursor: 0,
                defaultStatus: 'Published',
                defaultLength: 'medium',
                defaultCustomWords: 1000,
                defaultInlineImages: true,
                defaultInlineImageCount: 2,
                defaultUseLiveResearch: true,
                defaultMirrorImages: true,
                defaultTone: 'editorial',
                defaultNotes: '',
                activeWindowEnabled: false,
                activeStartHour: 9,
                activeEndHour: 22,
                whatsappAlertsEnabled: false,
                whatsappAlertNumber: '',
                nichePrompt: 'Digital Marketing, SEO, Social Media Growth, Web Development, and Online Business Tips',
                topicQueue: [],
                history: []
            }
        },
        { new: true, upsert: true, setDefaultsOnInsert: true }
    );
}

function normalizeBannerText(value) {
    return String(value ?? '');
}

function normalizeBannerBoolean(value) {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'number') return value === 1;
    if (typeof value === 'string') {
        const normalized = value.trim().toLowerCase();
        return ['true', '1', 'yes', 'on'].includes(normalized);
    }
    return false;
}

function formatBannerSettings(settings) {
    return {
        normalBannerText: normalizeBannerText(settings?.normalBannerText),
        isNormalActive: Boolean(settings?.isNormalActive),
        smmBannerText: normalizeBannerText(settings?.smmBannerText),
        isSmmActive: Boolean(settings?.isSmmActive)
    };
}

async function getOrCreateSiteSettings() {
    return SiteSettings.findOneAndUpdate(
        {},
        {
            $setOnInsert: {
                normalBannerText: '',
                isNormalActive: false,
                smmBannerText: '',
                isSmmActive: false,
                isSmmEnabled: true,
                hideOwnerName: false,
                aboutPageMode: 'real',
                blogBrandingEnabled: false,
                blogBrandName: 'stublogs',
                blogAuthorName: 'StuBlogs Team'
            }
        },
        {
            new: true,
            upsert: true,
            setDefaultsOnInsert: true
        }
    );
}

async function saveSiteSettingsBanner(payload = {}) {
    const nextValues = {
        normalBannerText: normalizeBannerText(payload.normalBannerText),
        isNormalActive: normalizeBannerBoolean(payload.isNormalActive),
        smmBannerText: normalizeBannerText(payload.smmBannerText),
        isSmmActive: normalizeBannerBoolean(payload.isSmmActive)
    };

    const settings = await SiteSettings.findOneAndUpdate(
        {},
        { $set: nextValues },
        {
            new: true,
            upsert: true,
            setDefaultsOnInsert: true
        }
    );

    return settings;
}
// 3. Notice Board Schema
const noticeSchema = new mongoose.Schema({
    title: String,
    message: String,
    author: { type: String, default: 'Admin' },
    date: { type: Date, default: Date.now }
});
const Notice = mongoose.model('Notice', noticeSchema);
// 1. Job Schema (Database format)
const jobSchema = new mongoose.Schema({
    title: String,
    type: String, // Full-time, Internship, Freelance
    location: String, // Remote, Mumbai, etc.
    description: String,
    date: { type: Date, default: Date.now }
});
const Job = mongoose.model('Job', jobSchema);

async function enrichStaffBountyTasks(tasks = []) {
    const emailList = [...new Set(tasks.map((task) => String(task.assignedStaffEmail || '').trim().toLowerCase()).filter(Boolean))];
    const staffRows = emailList.length
        ? await Staff.find({ email: { $in: emailList } }).select('email name empId profilePhoto').lean()
        : [];
    const staffMap = new Map(staffRows.map((staff) => [String(staff.email || '').trim().toLowerCase(), staff]));

    return tasks.map((task) => {
        const staff = staffMap.get(String(task.assignedStaffEmail || '').trim().toLowerCase()) || {};
        return {
            ...task,
            assignedStaffName: staff.name || task.assignedStaffEmail,
            assignedStaffEmpId: staff.empId || '',
            assignedStaffProfilePhoto: staff.profilePhoto || ''
        };
    });
}

// ==========================================
// 🚀 STAFF PORTAL APIs
// ==========================================

// API 1: Staff Login
app.post('/api/staff/login', loginLimiter, async (req, res) => {
    try {
        const { email, password } = req.body;
        const staff = await Staff.findOne({ email });
        if (staff && await bcrypt.compare(password, staff.password)) {
            // Create JWT Token
            const token = jwt.sign({
                email: staff.email,
                role: 'Staff',
                empId: staff.empId,
                name: staff.name
            }, process.env.JWT_SECRET, { expiresIn: '12h' });

            res.cookie('token', token, {
                httpOnly: true,
                secure: process.env.NODE_ENV === 'production',
                sameSite: 'Strict',
                maxAge: 12 * 60 * 60 * 1000 // 12 hours
            });

            // 🟢 Naya code: empId bhi frontend ko bhejo + token in body for mobile app
            res.json({
                success: true,
                token,
                staff: {
                    empId: staff.empId,
                    qrCodeString: staff.qrCodeString,
                    name: staff.name,
                    email: staff.email,
                    role: staff.role,
                    profilePhoto: staff.profilePhoto,
                    joiningDate: staff.joiningDate,
                    isOnline: staff.isOnline
                }
            });
        } else {
            res.json({ success: false, message: "Invalid Staff ID or Password" });
        }
    } catch (e) { res.status(500).json({ success: false, error: "Login Error" }); }
});

// GET Current Staff Context via Cookie
app.get('/api/staff/me', (req, res) => {
    const token = req.cookies.token;
    if (!token) return res.status(401).json({ success: false, message: "No active session." });

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (decoded.role === 'Staff') {
            // Re-fetch robust UI context from DB if needed, or simply return decoded values
            Staff.findOne({ email: decoded.email }).then(staff => {
                if (!staff) return res.status(401).json({ success: false });
                res.json({
                    success: true,
                    staff: {
                        empId: staff.empId,
                        qrCodeString: staff.qrCodeString,
                        name: staff.name,
                        email: staff.email,
                        role: staff.role,
                        profilePhoto: staff.profilePhoto,
                        joiningDate: staff.joiningDate,
                        isOnline: staff.isOnline
                    }
                });
            });
        } else {
            res.status(401).json({ success: false, message: "Role mismatch." });
        }
    } catch (err) {
        res.status(401).json({ success: false, message: "Token invalid or expired." });
    }
});
// 🟢 STAFF DUTY STATUS API (Online/Offline)
app.post('/api/staff/toggle-status', async (req, res) => {
    try {
        const email = (req.body.email || '').toLowerCase().trim();
        const isOnline = !!req.body.isOnline;
        if (!email) return res.status(400).json({ success: false, message: 'Email is required.' });

        const staff = await Staff.findOne({ email });
        if (!staff) return res.status(404).json({ success: false, message: 'Staff not found' });

        const dateString = getISTDateString(0);
        const now = new Date();
        let attendance = await Attendance.findOne({ staffEmail: email, dateString });

        if (isOnline) {
            if (!attendance) {
                attendance = new Attendance({
                    staffEmail: email,
                    staffName: staff.name,
                    empId: staff.empId || '',
                    dateString,
                    checkInTime: now,
                    status: 'Present',
                    breaks: []
                });
            }

            if (!attendance.checkOutTime) {
                if (!attendance.checkInTime) attendance.checkInTime = now;
                const openBreak = getOpenBreak(attendance);
                if (openBreak) openBreak.endTime = now;
                attendance.status = 'Present';
                const metrics = calculateAttendanceMetrics(attendance, now);
                attendance.totalWorkingMs = metrics.netWorkingMs;
                await attendance.save();
            }
        } else if (attendance && attendance.checkInTime && !attendance.checkOutTime) {
            // Legacy offline action is treated as "take break", not checkout.
            if (!getOpenBreak(attendance)) {
                attendance.breaks.push({ startTime: now, endTime: null });
                const metrics = calculateAttendanceMetrics(attendance, now);
                attendance.totalWorkingMs = metrics.netWorkingMs;
                await attendance.save();
            }
        }

        staff.isOnline = isOnline;
        staff.lastActive = Date.now();
        await staff.save();

        res.json({ success: true, isOnline: staff.isOnline, attendance });
    } catch (e) {
        res.status(500).json({ success: false, error: "Server Error" });
    }
});

// ==========================================
// 🕒 NEW ATTENDANCE APIs (Check-In Workflow)
// ==========================================
app.post('/api/staff/check-in', async (req, res) => {
    try {
        const email = (req.body.email || '').toLowerCase().trim();
        if (!email) return res.status(400).json({ success: false, message: 'Email is required.' });

        const staff = await Staff.findOne({ email });
        if (!staff) return res.status(404).json({ success: false, message: 'Staff not found.' });

        const dateString = getISTDateString(0);
        let attendance = await Attendance.findOne({ staffEmail: email, dateString });
        const now = new Date();

        if (!attendance) {
            attendance = new Attendance({
                staffEmail: email,
                staffName: staff.name,
                empId: staff.empId || '',
                dateString,
                checkInTime: now,
                status: 'Present',
                breaks: []
            });
        } else {
            if (attendance.checkOutTime) {
                return res.status(400).json({ success: false, message: 'Shift already ended for today.' });
            }
            if (!attendance.checkInTime) attendance.checkInTime = now;
            attendance.status = 'Present';
        }

        const openBreak = getOpenBreak(attendance);
        if (openBreak) openBreak.endTime = now;

        const metrics = calculateAttendanceMetrics(attendance, now);
        attendance.totalWorkingMs = metrics.netWorkingMs;
        await attendance.save();

        staff.isOnline = true;
        staff.lastActive = Date.now();
        await staff.save();

        // 📱 WhatsApp Notification
        sendTargetedMessage('DAILY_ATTENDANCE', `🟢 *Staff Check-In* 🟢\n\n*Name:* ${staff.name}\n*Emp ID:* ${staff.empId || 'N/A'}\n*Time:* ${new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}`).catch(err => console.error("WhatsApp Dispatch Error:", err));

        res.json({ success: true, message: 'Checked in successfully.', attendance, isOnline: true });
    } catch (e) {
        res.status(500).json({ success: false, message: 'Check-in failed.' });
    }
});

app.post('/api/staff/take-break', async (req, res) => {
    try {
        const email = (req.body.email || '').toLowerCase().trim();
        if (!email) return res.status(400).json({ success: false, message: 'Email is required.' });

        const dateString = getISTDateString(0);
        const attendance = await Attendance.findOne({ staffEmail: email, dateString });
        if (!attendance || !attendance.checkInTime) {
            return res.status(400).json({ success: false, message: 'Check in first.' });
        }
        if (attendance.checkOutTime) {
            return res.status(400).json({ success: false, message: 'Shift already ended.' });
        }
        if (getOpenBreak(attendance)) {
            return res.status(400).json({ success: false, message: 'Already on break.' });
        }

        attendance.breaks.push({ startTime: new Date(), endTime: null });
        const metrics = calculateAttendanceMetrics(attendance, new Date());
        attendance.totalWorkingMs = metrics.netWorkingMs;
        await attendance.save();

        await Staff.findOneAndUpdate({ email }, { isOnline: false, lastActive: Date.now() });
        res.json({ success: true, message: 'Break started.', attendance, isOnline: false });
    } catch (e) {
        res.status(500).json({ success: false, message: 'Could not start break.' });
    }
});

app.post('/api/staff/resume-work', async (req, res) => {
    try {
        const email = (req.body.email || '').toLowerCase().trim();
        if (!email) return res.status(400).json({ success: false, message: 'Email is required.' });

        const dateString = getISTDateString(0);
        const attendance = await Attendance.findOne({ staffEmail: email, dateString });
        if (!attendance || !attendance.checkInTime) {
            return res.status(400).json({ success: false, message: 'Check in first.' });
        }
        if (attendance.checkOutTime) {
            return res.status(400).json({ success: false, message: 'Shift already ended.' });
        }

        const openBreak = getOpenBreak(attendance);
        if (!openBreak) {
            return res.status(400).json({ success: false, message: 'No active break found.' });
        }

        openBreak.endTime = new Date();
        const metrics = calculateAttendanceMetrics(attendance, new Date());
        attendance.totalWorkingMs = metrics.netWorkingMs;
        await attendance.save();

        await Staff.findOneAndUpdate({ email }, { isOnline: true, lastActive: Date.now() });
        res.json({ success: true, message: 'Work resumed.', attendance, isOnline: true });
    } catch (e) {
        res.status(500).json({ success: false, message: 'Could not resume work.' });
    }
});

app.post('/api/staff/check-out', async (req, res) => {
    try {
        const email = (req.body.email || '').toLowerCase().trim();
        if (!email) return res.status(400).json({ success: false, message: 'Email is required.' });

        const dateString = getISTDateString(0);
        const attendance = await Attendance.findOne({ staffEmail: email, dateString });
        if (!attendance || !attendance.checkInTime) {
            return res.status(400).json({ success: false, message: 'Check in first.' });
        }
        if (attendance.checkOutTime) {
            return res.status(400).json({ success: false, message: 'Shift already ended.' });
        }

        const now = new Date();
        const openBreak = getOpenBreak(attendance);
        if (openBreak) openBreak.endTime = now;

        attendance.checkOutTime = now;
        const metrics = calculateAttendanceMetrics(attendance, now);
        attendance.totalWorkingMs = metrics.netWorkingMs;
        await attendance.save();

        const staff = await Staff.findOneAndUpdate({ email }, { isOnline: false, lastActive: Date.now() });

        // 📱 WhatsApp Notification
        const hoursWorked = (metrics.netWorkingMs / (1000 * 60 * 60)).toFixed(2);
        sendTargetedMessage('DAILY_ATTENDANCE', `🔴 *Staff Check-Out* 🔴\n\n*Name:* ${attendance.staffName}\n*Emp ID:* ${attendance.empId || 'N/A'}\n*Time:* ${new Date().toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata' })}\n*Hours Worked:* ${hoursWorked} hrs`).catch(err => console.error("WhatsApp Dispatch Error:", err));

        res.json({ success: true, message: 'Checked out successfully.', attendance, isOnline: false });
    } catch (e) {
        res.status(500).json({ success: false, message: 'Check-out failed.' });
    }
});

app.get('/api/staff/today-attendance', async (req, res) => {
    try {
        const token = req.cookies?.token;
        if (!token) return res.status(401).json({ success: false, message: 'No active session.' });

        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (decoded.role !== 'Staff') return res.status(401).json({ success: false, message: 'Role mismatch.' });

        const dateString = getISTDateString(0);
        const attendance = await Attendance.findOne({ staffEmail: decoded.email, dateString });
        const staff = await Staff.findOne({ email: decoded.email }).select('isOnline').lean();

        if (!attendance) {
            return res.json({ success: true, attendance: null, isOnline: !!staff?.isOnline });
        }

        const metrics = calculateAttendanceMetrics(attendance, new Date());
        const payload = attendance.toObject();
        payload.totalWorkingMsLive = metrics.netWorkingMs;
        payload.totalBreakMsLive = metrics.totalBreakMs;

        res.json({ success: true, attendance: payload, isOnline: !!staff?.isOnline });
    } catch (e) {
        res.status(500).json({ success: false, message: 'Failed to fetch today attendance.' });
    }
});

app.get('/api/staff/my-attendance', async (req, res) => {
    try {
        const token = req.cookies?.token;
        if (!token) return res.status(401).json({ success: false, message: 'No active session.' });

        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (decoded.role !== 'Staff') return res.status(401).json({ success: false, message: 'Role mismatch.' });

        const month = Number(req.query.month || 0);
        const year = Number(req.query.year || 0);
        const query = { staffEmail: decoded.email };

        if (month && year) {
            const prefix = `${year}-${String(month).padStart(2, '0')}`;
            query.dateString = { $regex: new RegExp(`^${prefix}`) };
        }

        const attendance = await Attendance.find(query).sort({ dateString: -1 }).lean();
        const enriched = attendance.map((rec) => {
            const metrics = calculateAttendanceMetrics(rec, new Date());
            return {
                ...rec,
                totalWorkingMsLive: rec.checkOutTime ? (rec.totalWorkingMs || 0) : metrics.netWorkingMs,
                totalBreakMsLive: metrics.totalBreakMs
            };
        });

        res.json({ success: true, attendance: enriched });
    } catch (e) {
        res.status(500).json({ success: false, message: 'Failed to fetch attendance history.' });
    }
});

app.get('/api/staff/download-attendance-report', async (req, res) => {
    try {
        const decoded = parseTokenFromRequest(req);
        if (!decoded || decoded.role !== 'Staff') {
            return res.status(401).json({ success: false, message: 'Unauthorized access.' });
        }

        const staff = await Staff.findOne({ email: decoded.email }).lean();
        if (!staff) return res.status(404).json({ success: false, message: 'Staff profile not found.' });

        const { month, year } = resolveMonthYear(req.query.month, req.query.year);
        const { pdfBuffer, fileName } = await createAttendanceReportPdf(staff, month, year);

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
        res.setHeader('Content-Length', pdfBuffer.length);
        res.end(pdfBuffer);
    } catch (e) {
        console.error('Staff attendance report PDF error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to generate attendance report PDF.' });
    }
});

app.get('/api/staff/download-payslip', async (req, res) => {
    try {
        const decoded = parseTokenFromRequest(req);
        if (!decoded || decoded.role !== 'Staff') {
            return res.status(401).json({ success: false, message: 'Unauthorized access.' });
        }

        const staff = await Staff.findOne({ email: decoded.email }).lean();
        if (!staff) return res.status(404).json({ success: false, message: 'Staff profile not found.' });

        const { month, year } = resolveMonthYear(req.query.month, req.query.year);
        const { pdfBuffer, fileName } = await createPayslipPdf(staff, month, year);

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
        res.setHeader('Content-Length', pdfBuffer.length);
        res.end(pdfBuffer);
    } catch (e) {
        console.error('Staff payslip PDF error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to generate payslip PDF.' });
    }
});

app.post('/api/staff/download-id-card', async (req, res) => {
    try {
        const decoded = parseTokenFromRequest(req);
        if (!decoded || decoded.role !== 'Staff') {
            return res.status(401).json({ success: false, message: 'Unauthorized access.' });
        }

        const { htmlContent, cardType } = req.body;
        if (!htmlContent) {
            return res.status(400).json({ success: false, message: 'HTML payload missing.' });
        }

        // Generate the PDF directly from the styled HTML
        const pdfBuffer = await renderHtmlToPdfBuffer(htmlContent);

        const safeCardType = String(cardType || 'Card').charAt(0).toUpperCase() + String(cardType || 'Card').slice(1);

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=VibeSphere_${safeCardType}_ID.pdf`);
        res.setHeader('Content-Length', pdfBuffer.length);
        res.end(pdfBuffer);
    } catch (e) {
        console.error('ID Card PDF Generation error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to generate ID card PDF.' });
    }
});

app.post('/api/staff/request-document-approval', async (req, res) => {
    try {
        const decoded = parseTokenFromRequest(req);
        if (!decoded || decoded.role !== 'Staff') {
            return res.status(401).json({ success: false, message: 'Unauthorized access.' });
        }

        const documentType = normalizeDocumentType(req.body.documentType);
        if (!documentType) {
            return res.status(400).json({ success: false, message: 'Invalid documentType. Use AttendanceReport or Payslip.' });
        }

        const { month, year } = resolveMonthYear(req.body.month, req.body.year);
        await DocumentApproval.findOneAndUpdate(
            { staffEmail: decoded.email, documentType, month, year },
            {
                $set: {
                    approvalStatus: 'Pending_Approval',
                    requestedAt: new Date(),
                    approvedAt: null,
                    approvedBy: ''
                }
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        if (documentType === 'AttendanceReport') {
            await Attendance.updateMany(
                { staffEmail: decoded.email, dateString: { $regex: new RegExp(monthRegexString(month, year)) } },
                { $set: { approvalStatus: 'Pending_Approval' } }
            );
        }

        io.to('Admin').emit('document_approval_requested', {
            staffEmail: decoded.email,
            documentType,
            month,
            year,
            approvalStatus: 'Pending_Approval'
        });

        res.json({ success: true, message: `${documentType} request submitted for admin approval.`, documentType, month, year, approvalStatus: 'Pending_Approval' });
    } catch (e) {
        console.error('Request document approval error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to submit document approval request.' });
    }
});

app.post('/api/admin/approve-document', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const documentType = normalizeDocumentType(req.body.documentType);
        if (!documentType) {
            return res.status(400).json({ success: false, message: 'Invalid documentType. Use AttendanceReport or Payslip.' });
        }

        const { month, year } = resolveMonthYear(req.body.month, req.body.year);

        let staffEmail = (req.body.staffEmail || '').toLowerCase().trim();
        if (!staffEmail && req.body.staffId) {
            const staffFromId = await Staff.findById(req.body.staffId).select('email').lean();
            staffEmail = staffFromId?.email || '';
        }

        if (!staffEmail) {
            return res.status(400).json({ success: false, message: 'staffEmail or staffId is required.' });
        }

        await DocumentApproval.findOneAndUpdate(
            { staffEmail, documentType, month, year },
            {
                $set: {
                    approvalStatus: 'Approved',
                    approvedAt: new Date(),
                    approvedBy: 'Admin'
                }
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        if (documentType === 'AttendanceReport') {
            await Attendance.updateMany(
                { staffEmail, dateString: { $regex: new RegExp(monthRegexString(month, year)) } },
                { $set: { approvalStatus: 'Approved' } }
            );
        }

        io.to(staffEmail).emit('document_approval_updated', {
            documentType,
            month,
            year,
            approvalStatus: 'Approved'
        });

        res.json({ success: true, message: `${documentType} marked as Approved.`, staffEmail, documentType, month, year, approvalStatus: 'Approved' });
    } catch (e) {
        console.error('Approve document error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to approve document.' });
    }
});

app.post('/api/admin/deny-document', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const documentType = normalizeDocumentType(req.body.documentType);
        if (!documentType) {
            return res.status(400).json({ success: false, message: 'Invalid documentType. Use AttendanceReport or Payslip.' });
        }

        const { month, year } = resolveMonthYear(req.body.month, req.body.year);

        let staffEmail = (req.body.staffEmail || '').toLowerCase().trim();
        if (!staffEmail && req.body.staffId) {
            const staffFromId = await Staff.findById(req.body.staffId).select('email').lean();
            staffEmail = staffFromId?.email || '';
        }

        if (!staffEmail) {
            return res.status(400).json({ success: false, message: 'staffEmail or staffId is required.' });
        }

        await DocumentApproval.findOneAndUpdate(
            { staffEmail, documentType, month, year },
            {
                $set: {
                    approvalStatus: 'Denied',
                    approvedAt: new Date(),
                    approvedBy: 'Admin'
                }
            },
            { upsert: true, new: true, setDefaultsOnInsert: true }
        );

        if (documentType === 'AttendanceReport') {
            await Attendance.updateMany(
                { staffEmail, dateString: { $regex: new RegExp(monthRegexString(month, year)) } },
                { $set: { approvalStatus: 'Denied' } }
            );
        }

        io.to(staffEmail).emit('document_approval_updated', {
            documentType,
            month,
            year,
            approvalStatus: 'Denied'
        });

        res.json({ success: true, message: `${documentType} marked as Denied.`, staffEmail, documentType, month, year, approvalStatus: 'Denied' });
    } catch (e) {
        console.error('Deny document error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to deny document.' });
    }
});

app.get('/api/staff/my-document-approvals', async (req, res) => {
    try {
        const decoded = parseTokenFromRequest(req);
        if (!decoded || decoded.role !== 'Staff') {
            return res.status(401).json({ success: false, message: 'Unauthorized access.' });
        }

        const approvals = await DocumentApproval.find({ staffEmail: decoded.email })
            .sort({ year: -1, month: -1, requestedAt: -1 })
            .lean();

        res.json({ success: true, approvals });
    } catch (e) {
        console.error('My document approvals error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to fetch document approvals.' });
    }
});

app.get('/api/admin/document-approvals', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const statusFilter = String(req.query.status || 'Pending_Approval');
        const query = statusFilter && statusFilter !== 'all' ? { approvalStatus: statusFilter } : {};

        const approvals = await DocumentApproval.find(query)
            .sort({ requestedAt: 1, year: 1, month: 1 })
            .lean();

        const staffEmails = [...new Set(approvals.map((item) => item.staffEmail).filter(Boolean))];
        const staffRows = staffEmails.length
            ? await Staff.find({ email: { $in: staffEmails } }).select('email name empId profilePhoto').lean()
            : [];
        const staffMap = new Map(staffRows.map((row) => [row.email, row]));

        const enriched = approvals.map((item) => {
            const staff = staffMap.get(item.staffEmail) || {};
            return {
                ...item,
                staffName: staff.name || item.staffEmail,
                staffEmpId: staff.empId || '',
                staffId: staff._id || null,
                staffProfilePhoto: staff.profilePhoto || ''
            };
        });

        res.json({ success: true, approvals: enriched });
    } catch (e) {
        console.error('Admin document approvals list error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to fetch document approvals list.' });
    }
});

app.get('/api/admin/preview-document/:docType/:recordId', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const requestedDocType = normalizeDocumentType(req.params.docType);
        if (!requestedDocType) {
            return res.status(400).json({ success: false, message: 'Invalid document type.' });
        }

        const approval = await DocumentApproval.findById(req.params.recordId).lean();
        if (!approval) {
            return res.status(404).json({ success: false, message: 'Document approval request not found.' });
        }

        if (approval.documentType !== requestedDocType) {
            return res.status(400).json({ success: false, message: 'Document type mismatch for this approval record.' });
        }

        const staff = await Staff.findOne({ email: approval.staffEmail }).lean();
        if (!staff) {
            return res.status(404).json({ success: false, message: 'Staff profile not found.' });
        }

        const previewStatus = approval.approvalStatus === 'Approved'
            ? 'Pending_Approval'
            : (approval.approvalStatus || 'Unverified');

        const generator = requestedDocType === 'AttendanceReport' ? createAttendanceReportPdf : createPayslipPdf;
        const generatorOptions = requestedDocType === 'AttendanceReport'
            ? previewStatus
            : {
                approvalStatus: previewStatus
            };
        const { pdfBuffer } = requestedDocType === 'AttendanceReport'
            ? await generator(staff, approval.month, approval.year, generatorOptions)
            : await generator(staff, approval.month, approval.year, generatorOptions);

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'inline; filename="preview.pdf"');
        res.setHeader('Content-Length', pdfBuffer.length);
        res.end(pdfBuffer);
    } catch (e) {
        console.error('Admin preview document PDF error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to generate preview document PDF.' });
    }
});

app.get('/api/admin/staff/:staffId/download-attendance-report', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const staff = await Staff.findById(req.params.staffId).lean();
        if (!staff) return res.status(404).json({ success: false, message: 'Staff profile not found.' });

        const { month, year } = resolveMonthYear(req.query.month, req.query.year);
        const { pdfBuffer, fileName } = await createAttendanceReportPdf(staff, month, year);

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
        res.setHeader('Content-Length', pdfBuffer.length);
        res.end(pdfBuffer);
    } catch (e) {
        console.error('Admin attendance report PDF error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to generate attendance report PDF.' });
    }
});

app.get('/api/admin/staff/:staffId/download-payslip', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const staff = await Staff.findById(req.params.staffId).lean();
        if (!staff) return res.status(404).json({ success: false, message: 'Staff profile not found.' });

        const { month, year } = resolveMonthYear(req.query.month, req.query.year);
        const { pdfBuffer, fileName } = await createPayslipPdf(staff, month, year);

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `attachment; filename=${fileName}`);
        res.setHeader('Content-Length', pdfBuffer.length);
        res.end(pdfBuffer);
    } catch (e) {
        console.error('Admin payslip PDF error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to generate payslip PDF.' });
    }
});

app.get('/api/staff/bounty-tasks', async (req, res) => {
    try {
        const decoded = parseTokenFromRequest(req);
        if (!decoded || decoded.role !== 'Staff') {
            return res.status(401).json({ success: false, message: 'Unauthorized access.' });
        }

        const tasks = await StaffBountyTask.find({ assignedStaffEmail: String(decoded.email || '').trim().toLowerCase() })
            .sort({ createdAt: -1, updatedAt: -1 })
            .lean();

        res.json({ success: true, tasks });
    } catch (e) {
        console.error('Fetch staff bounty tasks error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to fetch your tasks.' });
    }
});

app.post('/api/staff/bounty-tasks/:id/submit', async (req, res) => {
    try {
        const decoded = parseTokenFromRequest(req);
        if (!decoded || decoded.role !== 'Staff') {
            return res.status(401).json({ success: false, message: 'Unauthorized access.' });
        }

        const submissionLink = String(req.body.submissionLink || '').trim();
        if (!submissionLink) {
            return res.status(400).json({ success: false, message: 'Submission link is required.' });
        }

        const task = await StaffBountyTask.findById(req.params.id);
        if (!task) {
            return res.status(404).json({ success: false, message: 'Task not found.' });
        }
        if (task.assignedStaffEmail !== String(decoded.email || '').trim().toLowerCase()) {
            return res.status(403).json({ success: false, message: 'You can only submit your own assigned tasks.' });
        }
        if (!['Assigned', 'Revision'].includes(task.status)) {
            return res.status(400).json({ success: false, message: 'This task is not open for submission.' });
        }

        task.submissionLink = submissionLink;
        task.status = 'Submitted';
        task.adminFeedback = '';
        await task.save();

        io.to('Admin').emit('bounty_task_updated', { action: 'submitted', taskId: task._id });
        io.to(task.assignedStaffEmail).emit('bounty_task_updated', { action: 'submitted', taskId: task._id });

        res.json({ success: true, message: 'Work submitted successfully.' });
    } catch (e) {
        console.error('Submit staff bounty task error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to submit task.' });
    }
});
// API 2: Get Staff Tasks (Dashbaord Load Hote Hi Chalegi)
app.post('/api/staff/tasks', async (req, res) => {
    try {
        const { email } = req.body; // Kis staff ne login kiya hai
        const tasks = await Task.find({ assignedTo: email }).sort({ dateAssigned: -1 });
        res.json({ success: true, tasks: tasks });
    } catch (e) { res.status(500).json({ success: false, error: "Fetch Error" }); }
});
// API 2B: Get Staff Live Earnings (Commission Engine Tracker)
// API 2B: Get Staff Live Earnings (Commission Engine Tracker)
app.post('/api/staff/stats', async (req, res) => {
    try {
        const { email } = req.body;
        const normalizedEmail = String(email || '').trim().toLowerCase();
        const staff = await Staff.findOne({ email: normalizedEmail });

        if (!staff) return res.json({ success: false, message: "Staff not found" });

        const todayIst = getISTDateString(0);
        const currentMonth = Number(todayIst.slice(5, 7));
        const currentYear = Number(todayIst.slice(0, 4));

        const [
            monthlyCommissionSummary,
            completedLeadTasks,
            completedBountyTasks
        ] = await Promise.all([
            getMonthlyApprovedCommissionSummary(normalizedEmail, currentMonth, currentYear),
            Task.countDocuments({
                assignedTo: normalizedEmail,
                status: { $in: ['interested', 'rejected'] }
            }),
            StaffBountyTask.countDocuments({
                assignedStaffEmail: normalizedEmail,
                status: 'Approved'
            })
        ]);

        res.json({
            success: true,
            totalEarnings: staff.totalEarnings || 0,
            pendingPayout: staff.pendingPayout || 0,
            monthlyTarget: staff.monthlyTarget || 50000,
            currentMonthEarnings: monthlyCommissionSummary.totalCommission || 0,
            currentMonthApprovedItems: monthlyCommissionSummary.approvedTaskCount || 0,
            completedTasks: Number(completedLeadTasks || 0) + Number(completedBountyTasks || 0)
        });
    } catch (e) {
        res.status(500).json({ success: false, error: "Fetch Error" });
    }
});

app.get('/api/staff/earnings-ledger', async (req, res) => {
    try {
        const decoded = parseTokenFromRequest(req);
        if (!decoded || decoded.role !== 'Staff') {
            return res.status(401).json({ success: false, message: 'Unauthorized access.' });
        }

        const todayIst = getISTDateString(0);
        const fallbackMonth = Number(todayIst.slice(5, 7));
        const fallbackYear = Number(todayIst.slice(0, 4));
        const month = parsePositiveInt(req.query.month, fallbackMonth);
        const year = parsePositiveInt(req.query.year, fallbackYear);

        const summary = await getMonthlyApprovedCommissionSummary(decoded.email, month, year);
        const rows = (summary.rows || [])
            .slice()
            .sort((a, b) => new Date(b.date || 0) - new Date(a.date || 0))
            .map((row) => {
                const isBounty = String(row.orderId || '').startsWith('BT-');
                const taskName = isBounty
                    ? (row.packageName || 'Bounty Task')
                    : `${row.clientName || 'Client'}${row.packageName ? ` - ${row.packageName}` : ''}`;

                return {
                    date: row.date,
                    dateLabel: row.dateLabel,
                    referenceId: row.orderId || 'NA',
                    taskName,
                    source: isBounty ? 'Bounty' : 'Commission',
                    amount: Number(row.commission || 0),
                    status: 'Credited'
                };
            });

        res.json({
            success: true,
            month,
            year,
            totalAmount: summary.totalCommission || 0,
            totalItems: summary.approvedTaskCount || 0,
            rows
        });
    } catch (e) {
        console.error('Staff earnings ledger error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to fetch earnings ledger.' });
    }
});
// ==========================================
// 💸 PAYOUT SYSTEM APIs
// ==========================================

// 1. Staff Request Karega (Staff Dashboard se)
app.post('/api/staff/request-payout', async (req, res) => {
    try {
        const { email } = req.body;
        const staff = await Staff.findOne({ email });

        if (!staff || staff.pendingPayout <= 0) {
            return res.json({ success: false, message: "You have no pending balance to request." });
        }

        // Check karo ki pehle se koi request pending toh nahi hai (Spam rokne ke liye)
        const existingReq = await Payout.findOne({ staffEmail: email, status: 'Pending' });
        if (existingReq) {
            return res.json({ success: false, message: "Aapki ek payout request pehle se pending hai Admin ke paas!" });
        }

        const newPayout = new Payout({
            staffEmail: staff.email,
            staffName: staff.name,
            staffEmpId: staff.empId || '',
            amount: staff.pendingPayout // Jitna pending hai sabka request laga diya
        });
        await newPayout.save();

        res.json({ success: true, message: "Payout Request Sent to Admin! 💸" });
    } catch (e) {
        res.status(500).json({ success: false, error: "Server Error" });
    }
});

// 2. Admin Saari Requests Dekhega (Admin Panel se)
app.get('/api/admin/payout-requests', checkAuth, async (req, res) => {
    try {
        const requests = await Payout.find().sort({ date: -1 });
        res.json({ success: true, requests });
    } catch (e) {
        res.status(500).json({ success: false, error: "Fetch Error" });
    }
});

// 3. Admin Approve Karega (Admin Panel se)
app.post('/api/admin/approve-payout', checkAuth, async (req, res) => {
    try {
        const { id } = req.body;
        const payout = await Payout.findById(id);

        if (!payout || payout.status !== 'Pending') {
            return res.json({ success: false, message: "Invalid Request or Already Paid" });
        }

        const staff = await Staff.findOne({ email: payout.staffEmail }).select('name email empId').lean();
        let financeTransaction = null;

        if (payout.financeTransactionId) {
            financeTransaction = await FinancialTransaction.findById(payout.financeTransactionId);
        }
        if (!financeTransaction) {
            financeTransaction = await FinancialTransaction.findOne({ payoutRequestId: payout._id, type: 'SALARY' });
        }
        if (!financeTransaction) {
            financeTransaction = await FinancialTransaction.create({
                title: `Salary payout - ${payout.staffName || staff?.name || payout.staffEmail || 'Staff'}`,
                amount: Number(payout.amount || 0),
                type: 'SALARY',
                kind: 'debit',
                category: 'Payout Approval',
                source: 'PAYOUT_APPROVAL',
                meta: 'Approved payout request',
                notes: `Auto-generated on payout approval for request ${payout._id}`,
                staffName: payout.staffName || staff?.name || '',
                staffEmail: payout.staffEmail || staff?.email || '',
                staffEmpId: payout.staffEmpId || staff?.empId || '',
                payoutRequestId: payout._id,
                date: new Date()
            });
        }

        // 🟢 MAGIC: Staff ke pending payout se amount kaat lo (Total Earnings wahi rahegi)
        await Staff.findOneAndUpdate(
            { email: payout.staffEmail },
            { $inc: { pendingPayout: -payout.amount } }
        );

        // Request ko Paid mark kar do
        payout.status = 'Paid';
        payout.financeTransactionId = financeTransaction._id;
        payout.staffEmpId = payout.staffEmpId || staff?.empId || '';
        await payout.save();

        // 🟢 REAL-TIME: Notify Staff
        io.to(payout.staffEmail).emit('payout_approved');

        res.json({ success: true, message: "Payout Approved & Balance Updated! ✅" });
    } catch (e) {
        console.error("Payout Error:", e);
        res.status(500).json({ success: false, error: "Server Error" });
    }
});
// ==========================================
// 🏆 STAFF LEADERBOARD API
// ==========================================
app.get('/api/staff/leaderboard', async (req, res) => {
    try {
        // Sirf top 5 staff members ko lao jinki totalEarnings sabse zyada hai
        const leaderboard = await Staff.find({}, 'name profilePhoto totalEarnings')
            .sort({ totalEarnings: -1 })
            .limit(5);

        res.json({ success: true, leaderboard });
    } catch (err) {
        console.error("Leaderboard Error:", err);
        res.status(500).json({ success: false, error: "Failed to fetch leaderboard" });
    }
});
// API 3: Update Task (Jab Staff 'Save' button dabayega)
app.post('/api/staff/update-task', async (req, res) => {
    try {
        const { taskId, status, notes } = req.body;
        const updatedTask = await Task.findByIdAndUpdate(taskId, { status: status, notes: notes }, { new: true });

        // 🟢 REAL-TIME: Notify Admin for live performance updates
        io.emit('lead_status_updated', updatedTask);

        // 📱 WhatsApp Alert to Admin if completed
        if (status === 'completed' || status === 'closed' || status === 'won' || status === 'success') {
            const groupJid = process.env.WHATSAPP_GROUP_JID;
            if (groupJid) {
                const adminMsg = `✅ Staff Task Completed!\n\nStaff member ${updatedTask.assignedTo} has just completed a lead/task.\n\n👤 Client: ${updatedTask.clientName}\n📝 Notes: ${notes || 'None'}`;
                whatsappApi.sendTextMessage(groupJid, adminMsg).catch(err => console.error("Admin WA Err:", err));
            }
        }

        res.json({ success: true, message: "Lead Updated Successfully!" });
    } catch (e) { res.status(500).json({ success: false, error: "Update Error" }); }
});

// API 4: Get Notices
app.get('/api/staff/notices', async (req, res) => {
    try {
        const notices = await Notice.find().sort({ date: -1 }).limit(10);
        res.json({ success: true, notices: notices });
    } catch (e) { res.status(500).json({ success: false }); }
});
// ==========================================
// 💬 TEAM CHAT APIs & SOCKET LOGIC
// ==========================================

// 1. Get Global Settings (Chat chalu hai ya band?)
app.get('/api/chat/settings', async (req, res) => {
    try {
        let settings = await AppSettings.findOne();
        if (!settings) {
            settings = new AppSettings({ isChatBlocked: false });
            await settings.save();
        }
        res.json({ success: true, isChatBlocked: settings.isChatBlocked });
    } catch (e) { res.status(500).json({ success: false }); }
});

// 1b. Get Announcement Banner Settings
app.get('/api/site-settings/banners', async (req, res) => {
    try {
        const settings = await getOrCreateSiteSettings();
        res.json({ success: true, banners: formatBannerSettings(settings) });
    } catch (e) {
        console.error('Error in GET /api/site-settings/banners:', e);
        res.status(500).json({ success: false, error: 'Failed to load banner settings.' });
    }
});

async function updateBannerSettingsHandler(req, res) {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }

        const settings = await saveSiteSettingsBanner(req.body || {});
        res.json({
            success: true,
            message: 'Banner settings saved successfully.',
            banners: formatBannerSettings(settings)
        });
    } catch (e) {
        console.error('Error in banner settings update:', e);
        res.status(500).json({ success: false, error: e.message || 'Failed to save banner settings.' });
    }
}

app.post('/api/admin/site-settings/banners', checkAuth, updateBannerSettingsHandler);
app.put('/api/admin/site-settings/banners', checkAuth, updateBannerSettingsHandler);

// 1c. Compliance Mode / Feature Flags
app.get('/api/site-settings/compliance', async (req, res) => {
    try {
        const settings = await getOrCreateSiteSettings();
        res.set('Cache-Control', 'no-store');
        res.json({
            success: true,
            isSmmEnabled: settings.isSmmEnabled !== false,
            hideOwnerName: Boolean(settings.hideOwnerName),
            aboutPageMode: settings.aboutPageMode === 'fake' ? 'fake' : 'real',
            blogBrandingEnabled: Boolean(settings.blogBrandingEnabled),
            blogBrandName: String(settings.blogBrandName || 'stublogs').trim() || 'stublogs',
            blogAuthorName: String(settings.blogAuthorName || 'StuBlogs Team').trim() || 'StuBlogs Team'
        });
    } catch (e) {
        console.error('Error in GET /api/site-settings/compliance:', e);
        res.status(500).json({ success: false, error: 'Failed to load compliance settings.' });
    }
});

app.put('/api/admin/site-settings/compliance', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const updates = {};
        if (req.body.isSmmEnabled !== undefined) {
            updates.isSmmEnabled = Boolean(req.body.isSmmEnabled);
        }
        if (req.body.hideOwnerName !== undefined) {
            updates.hideOwnerName = Boolean(req.body.hideOwnerName);
        }
        if (req.body.aboutPageMode === 'real' || req.body.aboutPageMode === 'fake') {
            updates.aboutPageMode = req.body.aboutPageMode;
        }
        if (req.body.blogBrandingEnabled !== undefined) {
            updates.blogBrandingEnabled = Boolean(req.body.blogBrandingEnabled);
        }
        if (req.body.blogBrandName !== undefined) {
            updates.blogBrandName = String(req.body.blogBrandName || '').trim() || 'stublogs';
        }
        if (req.body.blogAuthorName !== undefined) {
            updates.blogAuthorName = String(req.body.blogAuthorName || '').trim() || 'StuBlogs Team';
        }
        if (!Object.keys(updates).length) {
            return res.status(400).json({ success: false, error: 'No valid settings fields provided.' });
        }

        const settings = await SiteSettings.findOneAndUpdate(
            {},
            { $set: updates },
            { new: true, upsert: true, setDefaultsOnInsert: true }
        );
        res.json({
            success: true,
            isSmmEnabled: settings.isSmmEnabled !== false,
            hideOwnerName: Boolean(settings.hideOwnerName),
            aboutPageMode: settings.aboutPageMode === 'fake' ? 'fake' : 'real',
            blogBrandingEnabled: Boolean(settings.blogBrandingEnabled),
            blogBrandName: String(settings.blogBrandName || 'stublogs').trim() || 'stublogs',
            blogAuthorName: String(settings.blogAuthorName || 'StuBlogs Team').trim() || 'StuBlogs Team'
        });
    } catch (e) {
        console.error('Error in PUT /api/admin/site-settings/compliance:', e);
        res.status(500).json({ success: false, error: 'Failed to save compliance settings.' });
    }
});

// ==========================================
// 📜 LEGAL PAGES CMS APIs
// ==========================================
app.get('/api/legal/:slug', async (req, res) => {
    try {
        const page = await LegalPage.findOne({ pageSlug: req.params.slug });
        let content = page ? page.content : '';
        const wantsRaw = req.query.raw === '1' && isAdminCookieRequest(req);
        if (!wantsRaw && content) {
            const settings = await getOrCreateSiteSettings().catch(() => null);
            if (settings?.hideOwnerName) {
                content = maskOwnerNameText(content);
            }
        }
        res.set('Cache-Control', 'no-store');
        res.json({ success: true, content });
    } catch (e) {
        res.status(500).json({ success: false, error: 'Failed to fetch legal page' });
    }
});

app.post('/api/admin/legal/:slug', checkAuth, checkSuperAdmin, async (req, res) => {
    try {
        const { content } = req.body;
        let page = await LegalPage.findOne({ pageSlug: req.params.slug });
        if (page) {
            page.content = content || '';
            await page.save();
        } else {
            page = new LegalPage({ pageSlug: req.params.slug, content: content || '' });
            await page.save();
        }
        res.json({ success: true, message: 'Legal page saved successfully', page });
    } catch (e) {
        res.status(500).json({ success: false, error: 'Failed to save legal page' });
    }
});

// 2. Fetch Chat History (Pichle 100 messages)
app.get('/api/chat/history', async (req, res) => {
    try {
        const messages = await Chat.find().sort({ date: 1 }).limit(100);
        const pinnedMessage = await Chat.findOne({ isPinned: true }).sort({ pinnedAt: -1, date: -1 });
        res.json({ success: true, messages, pinnedMessage });
    } catch (e) { res.status(500).json({ success: false }); }
});

// 2.5 Mobile/API Send Message
app.post('/api/chat/send', async (req, res) => {
    try {
        const role = req.body.role === 'Admin' ? 'Admin' : 'Staff';
        const senderEmail = String(req.body.senderEmail || '').trim().toLowerCase();
        const senderName = String(req.body.senderName || '').trim();
        const message = String(req.body.message || '').trim();
        const fileUrl = String(req.body.fileUrl || '').trim();
        const fileType = String(req.body.fileType || '').trim();
        const fileName = String(req.body.fileName || '').trim();

        if (!message && !fileUrl) {
            return res.status(400).json({ success: false, message: 'Message cannot be empty.' });
        }

        const settings = await AppSettings.findOne();
        if (settings && settings.isChatBlocked && role !== 'Admin') {
            return res.status(403).json({ success: false, message: 'Admin has blocked the team chat.' });
        }

        let staffRecord = null;
        if (role !== 'Admin') {
            if (!senderEmail) {
                return res.status(400).json({ success: false, message: 'Sender email is required.' });
            }

            staffRecord = await Staff.findOne({ email: senderEmail });
            if (!staffRecord) {
                return res.status(404).json({ success: false, message: 'Staff account not found.' });
            }

            if (staffRecord.isMuted) {
                return res.status(403).json({ success: false, message: 'You have been muted by Admin.' });
            }
        }

        const newMessage = new Chat({
            senderName: senderName || staffRecord?.name || 'Staff Member',
            senderEmail: senderEmail || staffRecord?.email || '',
            role,
            message,
            fileUrl,
            fileType,
            fileName,
            profilePhoto: String(req.body.profilePhoto || '').trim() || staffRecord?.profilePhoto || '',
            replyTo: req.body.replyTo ? {
                messageId: req.body.replyTo.messageId || null,
                senderName: req.body.replyTo.senderName || '',
                previewText: req.body.replyTo.previewText || ''
            } : undefined
        });

        await newMessage.save();
        io.to('admin_team_room').emit('team_receive_msg', newMessage);

        res.json({ success: true, message: 'Message sent successfully.', chatMessage: newMessage });
    } catch (e) {
        console.error('Chat send API error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to send chat message.' });
    }
});

// ==========================================
// ☁️ CHAT FILE UPLOAD API (ImgBB + Cloudinary)
// ==========================================
app.post('/api/chat/upload', upload.single('file'), async (req, res) => {
    try {
        const file = req.file;
        if (!file) return res.status(400).json({ success: false, message: 'No file uploaded!' });

        const mimeType = file.mimetype;
        let fileUrl = '';
        let fileType = '';
        let fileName = file.originalname;

        if (mimeType.startsWith('image/')) {
            fileType = 'image';
            if (req.query.cloudinary === 'true') {
                // 📸 Logo Image → Cloudinary (Preserve Transparency)
                fileUrl = await uploadToCloudinary(file.buffer, fileName, mimeType, {
                    folder: 'vibesphere-chat',
                    preserveTransparentLogo: true
                });
                console.log('✅ Logo image uploaded to Cloudinary:', fileUrl);
            } else {
                // 📸 Regular Image → Cloudinary first, ImgBB fallback
                fileUrl = await uploadImageToCloudOrImgBB(file.buffer, fileName, mimeType, { folder: 'vibesphere-chat' });
                console.log('✅ Chat image uploaded:', fileUrl);
            }
        } else if (mimeType === 'application/pdf') {
            // 📄 PDF → Cloudinary
            fileType = 'pdf';
            fileUrl = await uploadToCloudinary(file.buffer, fileName, mimeType);
            console.log('✅ PDF uploaded to Cloudinary:', fileUrl);
        } else if (mimeType.startsWith('audio/')) {
            // 🎤 Audio (Voice Notes) → Cloudinary
            fileType = 'audio';
            fileUrl = await uploadToCloudinary(file.buffer, fileName, mimeType);
            console.log('✅ Audio uploaded to Cloudinary:', fileUrl);
        } else {
            return res.status(400).json({ success: false, message: 'Only images, PDFs and audio files are allowed!' });
        }

        res.json({ success: true, fileUrl, fileType, fileName });
    } catch (e) {
        console.error('☁️ Upload Error:', e.message);
        res.status(500).json({ success: false, message: 'File upload failed: ' + e.message });
    }
});

// 3. Admin: Toggle Global Chat Block
app.post('/api/admin/toggle-chat', checkAuth, async (req, res) => {
    try {
        let settings = await AppSettings.findOne();
        settings.isChatBlocked = !settings.isChatBlocked;
        await settings.save();

        // Sabko live batao ki chat band/chalu ho gayi
        io.to('admin_team_room').emit('team_chat_status_changed', { isChatBlocked: settings.isChatBlocked });
        res.json({ success: true, isChatBlocked: settings.isChatBlocked, message: settings.isChatBlocked ? "Chat Blocked! 🚫" : "Chat Unblocked! ✅" });
    } catch (e) { res.status(500).json({ success: false }); }
});

// 4. Admin: Mute/Unmute Staff
app.post('/api/admin/mute-staff', checkAuth, async (req, res) => {
    try {
        const { email, isMuted } = req.body;
        await Staff.findOneAndUpdate({ email }, { isMuted });
        res.json({ success: true, message: isMuted ? "Staff Muted! 🤐" : "Staff Unmuted! 🗣️" });
    } catch (e) { res.status(500).json({ success: false }); }
});

// 5. Admin: Delete Message
app.delete('/api/admin/delete-message/:id', checkAuth, async (req, res) => {
    try {
        const deleted = await Chat.findByIdAndDelete(req.params.id);
        io.to('admin_team_room').emit('team_message_deleted', req.params.id); // Live sabke screen se message hatao
        if (deleted?.isPinned) {
            io.to('admin_team_room').emit('team_message_pinned', null);
        }
        res.json({ success: true, message: "Message Deleted 🗑️" });
    } catch (e) { res.status(500).json({ success: false }); }
});

app.post('/api/admin/pin-message/:id', checkAuth, async (req, res) => {
    try {
        await Chat.updateMany({ isPinned: true }, { $set: { isPinned: false, pinnedAt: null } });
        const message = await Chat.findByIdAndUpdate(
            req.params.id,
            { $set: { isPinned: true, pinnedAt: new Date() } },
            { new: true }
        );
        if (!message) return res.status(404).json({ success: false, message: 'Message not found.' });
        io.to('admin_team_room').emit('team_message_pinned', message);
        res.json({ success: true, message: 'Message pinned successfully.', pinnedMessage: message });
    } catch (e) {
        res.status(500).json({ success: false, message: 'Failed to pin message.' });
    }
});
// 🟢 NAYA: Update Custom Staff Target API
app.post('/api/admin/update-target', checkAuth, async (req, res) => {
    try {
        const { email, newTarget } = req.body;
        if (!newTarget || newTarget <= 0) return res.json({ success: false, message: "Invalid target amount!" });

        const staff = await Staff.findOne({ email });
        if (!staff) return res.json({ success: false, message: "Staff nahi mila!" });

        staff.monthlyTarget = newTarget;
        await staff.save();

        // 🟢 REAL-TIME: Notify Admin/Global
        io.emit('staff_performance_updated');

        res.json({ success: true, message: "🎯 Target Updated Successfully!" });
    } catch (e) {
        res.status(500).json({ success: false, error: "Server Error" });
    }
});


// API 5: Change Password
app.post('/api/staff/update-password', async (req, res) => {
    try {
        const { email, currentPassword, newPassword } = req.body;
        const staff = await Staff.findOne({ email: email });

        if (staff && await bcrypt.compare(currentPassword, staff.password)) {
            staff.password = await bcrypt.hash(newPassword, 10);
            await staff.save();
            res.json({ success: true, message: "Password updated successfully!" });
        } else {
            res.json({ success: false, message: "Incorrect current password!" });
        }
    } catch (e) { res.status(500).json({ success: false, error: "Server Error" }); }
});

// API 6: Update Profile Photo (Base64 Format me)
app.post('/api/staff/update-photo', async (req, res) => {
    try {
        const { email, photoBase64 } = req.body;
        await Staff.findOneAndUpdate({ email: email }, { profilePhoto: photoBase64 });
        res.json({ success: true, message: "Photo updated!" });
    } catch (e) { res.status(500).json({ success: false }); }
});
// 🟢 STAFF FORGOT PASSWORD (SEND OTP) - 24H ACCOUNT LIMIT SECURED
app.post('/api/staff/forgot-password', otpLimiter, async (req, res) => {
    try {
        const { email } = req.body;
        const staff = await Staff.findOne({ email });

        if (!staff) return res.json({ success: false, message: "No staff account found with this email." });

        // 🟢 THE 24-HOUR LOGIC MAGIC (For Staff)
        const now = Date.now();
        const windowTime = 24 * 60 * 60 * 1000;

        if (!staff.otpWindowStart || (now - staff.otpWindowStart.getTime() > windowTime)) {
            staff.otpWindowStart = now;
            staff.otpRequestCount = 0;
        }

        if (staff.otpRequestCount >= 3) {
            return res.json({ success: false, message: "🚨 Limit Reached! Staff accounts can only request 3 OTPs per 24 hours." });
        }

        staff.otpRequestCount += 1;
        // 🟢 ---------------------------

        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        staff.resetOtp = await bcrypt.hash(otp, 10);
        staff.resetOtpExpiry = new Date(now + 15 * 60 * 1000);
        await staff.save();

        let mailOptions = {
            from: process.env.EMAIL_USER,
            to: staff.email,
            subject: "🔒 Staff Password Reset - VibeSphere Media",
            html: `
                <div style="font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif; background-color: #f4f7fe; padding: 40px 20px;">
                    <div style="max-width: 500px; margin: 0 auto; background-color: #ffffff; padding: 40px 30px; border-radius: 12px; box-shadow: 0 10px 25px rgba(0,0,0,0.05); text-align: center;">
                        <h2 style="color: #1e293b; margin-top: 0; font-size: 28px; letter-spacing: -0.5px;">VibeSphere<span style="color: #6c63ff;">.</span></h2>
                        <h3 style="color: #334155; font-size: 18px; font-weight: 600; margin-bottom: 25px; border-bottom: 2px solid #f1f5f9; padding-bottom: 15px;">Password Reset Request</h3>
                        <p style="color: #475569; font-size: 16px; line-height: 1.6; text-align: left;">Hello <strong>${staff.name}</strong>,</p>
                        <p style="color: #475569; font-size: 16px; line-height: 1.6; text-align: left;">We received a request to reset the password for your staff portal. Please use the secure verification code below to proceed:</p>
                        <div style="margin: 35px 0; padding: 25px; background-color: #f8fafc; border: 2px dashed #cbd5e1; border-radius: 10px;">
                            <p style="margin: 0 0 10px 0; font-size: 12px; color: #64748b; text-transform: uppercase; font-weight: 600;">Your 6-Digit OTP</p>
                            <h1 style="margin: 0; color: #6c63ff; font-size: 28px; letter-spacing: 8px;">${otp}</h1>
                        </div>
                        <p style="color: #dc2626; font-size: 14px; font-weight: 600;">⏳ This OTP is valid for exactly 15 minutes.</p>
                        <p style="color: #64748b; font-size: 14px; line-height: 1.5; text-align: left; margin-top: 35px;">If you did not request this password reset, please ignore this email.</p>
                    </div>
                </div>
            `
        };

        // --- WhatsApp Staff OTP Alert ---
        try {
            if (staff.whatsappNumber) {
                let cleaned = staff.whatsappNumber.toString().replace(/\D/g, '');
                if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
                if (cleaned.length === 10) cleaned = '91' + cleaned;
                const alertMsg = `🛠️ Staff Security OTP - VibeSphere Media\n\nHi ${staff.name || 'Staff'}, your official 6-digit verification OTP for staff password reset is: ${otp}.`;
                whatsappApi.sendTextMessage(cleaned, alertMsg);
            }
        } catch (waErr) {
            console.error('WhatsApp Staff OTP Alert Error:', waErr);
        }

        try {
            transporter.sendMail(mailOptions);
        } catch (e) { console.error('Staff OTP Email Error:', e); }
        res.json({ success: true, message: "OTP sent to your email! Please check inbox/spam." });
    } catch (e) { res.status(500).json({ success: false, error: "Server Error" }); }
});

// 🟢 STAFF RESET PASSWORD (VERIFY OTP & UPDATE)
app.post('/api/staff/reset-password', async (req, res) => {
    try {
        const { email, otp, newPassword } = req.body;
        const staff = await Staff.findOne({ email });

        if (!staff || !staff.resetOtp || staff.resetOtpExpiry < Date.now())
            return res.json({ success: false, message: "Invalid or Expired OTP." });

        if (await bcrypt.compare(otp, staff.resetOtp)) {
            staff.password = await bcrypt.hash(newPassword, 10); // Naya password encrypt karo
            staff.resetOtp = undefined; // Kachra saaf
            staff.resetOtpExpiry = undefined;
            await staff.save();
            res.json({ success: true, message: "Password updated successfully! You can login now." });
        } else {
            res.json({ success: false, message: "Incorrect OTP." });
        }
    } catch (e) { res.status(500).json({ success: false, error: "Reset Failed" }); }
});

// --- 3. Razorpay Setup ---
const razorpay = new Razorpay({
    key_id: process.env.RAZORPAY_KEY_ID,
    key_secret: process.env.RAZORPAY_KEY_SECRET
});

// ==========================================
// 🌟 REVIEW SYSTEM
// ==========================================

const reviewSchema = new mongoose.Schema({
    name: String,
    instaId: String,
    message: String,
    rating: { type: Number, default: 5 },
    avatar: { type: String, default: "" },
    date: { type: Date, default: Date.now }
});
const Review = mongoose.model('Review', reviewSchema);

// ==========================================
// 🏢 SERVICE SCHEMA
// ==========================================
const serviceSchema = new mongoose.Schema({
    title: { type: String, required: true },
    slug: { type: String, required: true, unique: true },  // e.g. 'instagram-growth'
    tagline: { type: String, default: '' },
    description: { type: String, default: '' },            // Short (for cards)
    fullDescription: { type: String, default: '' },        // Long (for detail page)
    aboutText: { type: String, default: '' },
    icon: { type: String, default: '🚀' },
    benefits: [{ iconUrl: String, title: String, description: String }],
    processSteps: [{ stepNumber: Number, title: String, description: String }],
    faqs: [{ question: String, answer: String }],
    isActive: { type: Boolean, default: true }
}, { timestamps: true });
const Service = mongoose.model('Service', serviceSchema);

// ==========================================
// 📦 PACKAGE SCHEMA (with Manual Geo-Pricing)
// ==========================================
const packageSchema = new mongoose.Schema({
    title: { type: String, required: true },
    description: { type: String, default: '' },
    features: [String],
    serviceId: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
    rating: { type: Number, default: 4.9, min: 1, max: 5 },
    faqs: [{ question: String, answer: String }],
    reviews: [{
        user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        userName: String,
        rating: { type: Number, min: 1, max: 5 },
        comment: String,
        status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
        createdAt: { type: Date, default: Date.now }
    }],
    pricing: {
        priceIN: { type: Number, required: true },     // India price in ₹
        priceUS: { type: Number, required: true },     // USA price in $
        priceGlobal: { type: Number, required: true } // Rest of world in $
    },
    isActive: { type: Boolean, default: true },
    isFeatured: { type: Boolean, default: false }
}, { timestamps: true });
const Package = mongoose.model('Package', packageSchema);

// ==========================================
// 🛒 CART SCHEMA (Server-side, auth-linked)
// ==========================================
const cartItemSchema = new mongoose.Schema({
    packageId: { type: mongoose.Schema.Types.ObjectId, ref: 'Package', required: true },
    quantity: { type: Number, default: 1, min: 1 },
    priceAtAdd: Number,   // Price locked at time of adding
    currency: { type: String, default: 'INR' } // 'INR', 'USD'
});
const cartSchema = new mongoose.Schema({
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    items: [cartItemSchema],
    updatedAt: { type: Date, default: Date.now }
});
const Cart = mongoose.model('Cart', cartSchema);

// ==========================================
// 🚀 SMM PLATFORM SCHEMA & MODEL
// ==========================================
const smmPlatformSchema = new mongoose.Schema({
    name: { type: String, required: true, unique: true },
    logoUrl: { type: String, required: true }
}, { timestamps: true });
const SmmPlatform = mongoose.model('SmmPlatform', smmPlatformSchema);

// ==========================================
// 💳 PAYMENT GATEWAY SCHEMA & MODEL
// ==========================================
const paymentGatewaySchema = new mongoose.Schema({
    gatewayId: { type: String, required: true, unique: true },
    isActive: { type: Boolean, default: false },
    apiKey: { type: String, default: '' },
    apiSecret: { type: String, default: '' },
    minOrder: { type: Number, default: 0 },
    maxOrder: { type: Number, default: 0 },
    upiId: { type: String, default: '' },
    payeeName: { type: String, default: 'VibeSphere' },
    qrImageUrl: { type: String, default: '' }
}, { timestamps: true });
const PaymentGateway = mongoose.models.PaymentGateway || mongoose.model('PaymentGateway', paymentGatewaySchema);

function encryptGatewaySecret(text) {
    if (!text) return text;
    const algorithm = 'aes-256-cbc';
    const key = crypto.createHash('sha256').update(process.env.JWT_SECRET || 'fallback_secret').digest();
    const iv = crypto.randomBytes(16);
    const cipher = crypto.createCipheriv(algorithm, key, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return `${iv.toString('hex')}:${encrypted}`;
}

function decryptGatewaySecret(text) {
    if (!text) return text;
    console.log("JWT_SECRET Length:", process.env.JWT_SECRET?.length);
    try {
        const parts = text.split(':');
        if (parts.length !== 2) return text;
        const iv = Buffer.from(parts[0], 'hex');
        const encryptedText = Buffer.from(parts[1], 'hex');
        const algorithm = 'aes-256-cbc';
        const key = crypto.createHash('sha256').update(process.env.JWT_SECRET || 'fallback_secret').digest();
        try {
            const decipher = crypto.createDecipheriv(algorithm, key, iv);
            let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
            decrypted += decipher.final('utf8');
            return decrypted;
        } catch (innerErr) {
            console.error('Decryption inner logic failed. Error message:', innerErr.message);
            return text;
        }
    } catch (err) {
        console.error('Decryption failed at outer try', err);
        return text;
    }
}

// ==========================================
// 🚀 SMM SERVICE SCHEMA & MODEL
// ==========================================
const DEFAULT_SMM_PLATFORM_LOGO = '/assets/images/default-platform.png';

const smmVariantSchema = new mongoose.Schema({
    name: { type: String, required: true },
    country: { type: String, default: '' },
    speed: { type: String, default: '' },
    refill: { type: String, default: '' },
    variantId: { type: Number, default: null },
    hasDynamicInput: { type: Boolean, default: false },
    inputType: { type: String, enum: ['none', 'text', 'textarea'], default: 'none' },
    inputLabel: { type: String, default: '' },
    discountPercent: { type: Number, default: 0 },
    price: { type: Number, required: true },
    minQty: { type: Number, required: true },
    maxQty: { type: Number, required: true },
    legacyServiceIds: { type: [String], default: [] }, // Internal compatibility map for legacy links
    description: { type: String, default: '' },
    providerId: { type: mongoose.Schema.Types.ObjectId, ref: 'SmmProvider', default: null },
    providerServiceId: { type: String, default: '' },
    providerRate: { type: Number, default: 0 },
    providerType: { type: String, default: '' },
    supportsRefill: { type: Boolean, default: false },
    supportsCancel: { type: Boolean, default: false }
}, { _id: false });

const smmProviderSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    apiUrl: { type: String, required: true, trim: true },
    apiKey: { type: String, required: true },
    currency: { type: String, enum: ['INR', 'USD'], default: 'INR' },
    usdToInrRate: { type: Number, default: 85 },
    markupPercent: { type: Number, default: 35 },
    minSellPrice: { type: Number, default: 1 },
    isActive: { type: Boolean, default: true },
    autoForwardOrders: { type: Boolean, default: true },
    lastBalance: { type: Number, default: null },
    lastBalanceCurrency: { type: String, default: '' },
    lastSyncedAt: { type: Date, default: null },
    lastError: { type: String, default: '' }
}, { timestamps: true });
const SmmProvider = mongoose.models.SmmProvider || mongoose.model('SmmProvider', smmProviderSchema);

const smmServiceSchema = new mongoose.Schema({
    serviceId: { type: Number, required: true, unique: true },
    legacyServiceIds: { type: [String], default: [] },
    platform: { type: String, required: true },
    category: { type: String, required: true },
    description: { type: String, default: '' },
    variants: { type: [smmVariantSchema], default: [] }
}, { timestamps: true });
const SmmService = mongoose.model('SmmService', smmServiceSchema);

function trimSmmText(value, fallback = '') {
    const normalized = value == null ? '' : String(value).trim();
    return normalized || fallback;
}

function uniqueSmmStrings(values = []) {
    return [...new Set((Array.isArray(values) ? values : [values]).map((value) => trimSmmText(value)).filter(Boolean))];
}

function compareSmmStrings(left, right) {
    return trimSmmText(left).localeCompare(trimSmmText(right), 'en', { sensitivity: 'base' });
}

function normalizeSmmInputType(value) {
    const normalized = trimSmmText(value).toLowerCase();
    if (normalized === 'textarea') return 'textarea';
    if (normalized === 'text') return 'text';
    return 'none';
}

function normalizeSmmQuantity(value, fallback) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed <= 0) {
        return fallback;
    }
    return Math.round(parsed);
}

function normalizeSmmPrice(value, fallback = 0) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) {
        return fallback;
    }
    return Number(parsed.toFixed(2));
}

function normalizeSmmDiscountPercent(value, fallback = 0) {
    const parsed = Number(value);
    if (!Number.isFinite(parsed) || parsed < 0) {
        return fallback;
    }
    return Number(Math.min(100, parsed).toFixed(2));
}

function getSmmVariantPricing(variant = {}) {
    const basePrice = normalizeSmmPrice(variant?.price, 0);
    const discountPercent = normalizeSmmDiscountPercent(variant?.discountPercent, 0);
    const discountAmount = discountPercent > 0
        ? Number((basePrice * (discountPercent / 100)).toFixed(2))
        : 0;
    const effectivePrice = Number(Math.max(0, basePrice - discountAmount).toFixed(2));

    return {
        basePrice,
        discountPercent,
        discountAmount,
        effectivePrice
    };
}

function buildSmmPlatformPrefix(platform) {
    const normalized = trimSmmText(platform).toLowerCase();
    if (normalized.includes('insta')) return 'ig';
    if (normalized.includes('youtube') || normalized === 'yt') return 'yt';
    if (normalized.includes('facebook') || normalized === 'fb') return 'fb';
    if (normalized.includes('twitter') || normalized === 'x') return 'tw';
    if (normalized.includes('tiktok')) return 'tk';
    if (normalized.includes('telegram')) return 'tg';
    return (normalized.replace(/[^a-z0-9]/g, '').slice(0, 3) || 'smm');
}

function buildSmmServiceId(platform, category) {
    const prefix = buildSmmPlatformPrefix(platform);
    const slug = trimSmmText(category)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
    return `${prefix}-${slug || 'service'}`;
}

function normalizeSmmServiceIdValue(value) {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
}

function collectSmmGlobalIdState(services = []) {
    const state = {
        maxId: 1097
    };

    const register = (value) => {
        const parsed = Number(value);
        if (Number.isInteger(parsed) && parsed >= 1098 && parsed > state.maxId) {
            state.maxId = parsed;
        }
    };

    (Array.isArray(services) ? services : []).forEach((service) => {
        register(service?.serviceId);
        (Array.isArray(service?.variants) ? service.variants : []).forEach((variant) => register(variant?.variantId));
    });

    return state;
}

function assignSmmVariantIdsInPlace(variants = [], state = collectSmmGlobalIdState()) {
    const nextState = state || collectSmmGlobalIdState();

    return (Array.isArray(variants) ? variants : []).map((variant) => {
        const existingVariantId = normalizeSmmServiceIdValue(variant?.variantId);

        if (Number.isInteger(existingVariantId) && existingVariantId > 0) {
            if (existingVariantId > nextState.maxId) {
                nextState.maxId = existingVariantId;
            }

            return {
                ...variant,
                variantId: existingVariantId
            };
        }

        nextState.maxId += 1;
        return {
            ...variant,
            variantId: nextState.maxId
        };
    });
}

async function getSmmGlobalIdState() {
    const services = await SmmService.find({}, 'serviceId variants.variantId').lean();
    return collectSmmGlobalIdState(services);
}

async function findSmmServiceByAnyId(anyServiceId) {
    const normalizedId = trimSmmText(anyServiceId);
    if (!normalizedId) return null;

    const numericServiceId = normalizeSmmServiceIdValue(normalizedId);
    return SmmService.findOne({
        $or: [
            ...(numericServiceId !== null ? [{ serviceId: numericServiceId }] : []),
            { legacyServiceIds: normalizedId },
            { 'variants.legacyServiceIds': normalizedId }
        ]
    });
}

function buildLegacySmmDescription(rawDoc = {}) {
    const description = trimSmmText(rawDoc.description || rawDoc.serviceDetails?.description);
    const startTime = trimSmmText(rawDoc.serviceDetails?.startTime);
    const parts = [];
    if (description) parts.push(description);
    if (startTime) parts.push(`Start time: ${startTime}`);
    return parts.join('\n\n');
}

function buildLegacyDynamicInput(rawDoc = {}) {
    const legacyExtraType = trimSmmText(rawDoc.extraInputType).toLowerCase();
    const hasDynamicInput = rawDoc.hasDynamicInput === true
        || rawDoc.hasCustomInput === true
        || ['custom_comments', 'poll_option', 'mentions'].includes(legacyExtraType);

    if (!hasDynamicInput) {
        return {
            hasDynamicInput: false,
            inputType: 'none',
            inputLabel: ''
        };
    }

    let inputType = normalizeSmmInputType(rawDoc.inputType || rawDoc.customInputType);
    if (inputType === 'none') {
        inputType = legacyExtraType === 'custom_comments' ? 'textarea' : 'text';
    }

    const inputLabel = trimSmmText(
        rawDoc.inputLabel
        || rawDoc.customInputLabel
        || (legacyExtraType === 'custom_comments' ? 'Enter Custom Comments (1 per line)' : 'Enter details')
    );

    return {
        hasDynamicInput: true,
        inputType,
        inputLabel
    };
}

function normalizeSmmVariantDynamicInput(rawVariant = {}, fallback = {}) {
    const rawInputType = normalizeSmmInputType(rawVariant.inputType || rawVariant.customInputType);
    const fallbackInputType = normalizeSmmInputType(fallback.inputType);
    const rawLabel = trimSmmText(rawVariant.inputLabel || rawVariant.customInputLabel);
    const fallbackLabel = trimSmmText(fallback.inputLabel);
    const hasDynamicInput = rawVariant.hasDynamicInput === true
        || rawVariant.hasCustomInput === true
        || fallback.hasDynamicInput === true
        || rawInputType !== 'none'
        || fallbackInputType !== 'none'
        || Boolean(rawLabel || fallbackLabel);

    if (!hasDynamicInput) {
        return {
            hasDynamicInput: false,
            inputType: 'none',
            inputLabel: ''
        };
    }

    const inputType = rawInputType !== 'none'
        ? rawInputType
        : (fallbackInputType !== 'none' ? fallbackInputType : 'text');

    return {
        hasDynamicInput: true,
        inputType,
        inputLabel: rawLabel || fallbackLabel || (inputType === 'textarea' ? 'Enter Custom Comments (1 per line)' : 'Enter details')
    };
}

function buildLegacyVariantName(rawDoc = {}, rawVariant = {}, category = '') {
    const explicitName = trimSmmText(rawVariant.name);
    if (explicitName) {
        return explicitName;
    }

    const serviceType = trimSmmText(rawDoc.serviceType);
    const quality = trimSmmText(rawVariant.quality);

    if (serviceType && quality && quality.toLowerCase() !== 'standard' && !serviceType.toLowerCase().includes(quality.toLowerCase())) {
        return `${serviceType} - ${quality}`;
    }

    return serviceType || quality || trimSmmText(category, 'Standard');
}

function normalizeSmmVariant(rawVariant = {}, fallback = {}) {
    const name = trimSmmText(rawVariant.name || fallback.name, 'Standard');
    const minQty = normalizeSmmQuantity(rawVariant.minQty ?? fallback.minQty, fallback.minQty ?? 10);
    const fallbackMaxQty = Math.max(minQty, normalizeSmmQuantity(fallback.maxQty, 10000));
    let maxQty = normalizeSmmQuantity(rawVariant.maxQty ?? fallback.maxQty, fallbackMaxQty);
    if (maxQty < minQty) {
        maxQty = minQty;
    }

    return {
        variantId: rawVariant.variantId || fallback.variantId,
        name,
        country: trimSmmText(rawVariant.country || fallback.country),
        speed: trimSmmText(rawVariant.speed || fallback.speed),
        refill: trimSmmText(rawVariant.refill ?? rawVariant.refillGuarantee ?? fallback.refill),
        ...normalizeSmmVariantDynamicInput(rawVariant, fallback),
        discountPercent: normalizeSmmDiscountPercent(rawVariant.discountPercent ?? fallback.discountPercent, normalizeSmmDiscountPercent(fallback.discountPercent, 0)),
        price: normalizeSmmPrice(rawVariant.price, normalizeSmmPrice(fallback.price, 0)),
        minQty,
        maxQty,
        legacyServiceIds: uniqueSmmStrings(rawVariant.legacyServiceIds || fallback.legacyServiceIds || []),
        description: trimSmmText(rawVariant.description ?? fallback.description),
        providerId: rawVariant.providerId ?? fallback.providerId ?? null,
        providerServiceId: trimSmmText(rawVariant.providerServiceId ?? fallback.providerServiceId),
        providerRate: normalizeSmmPrice(rawVariant.providerRate, normalizeSmmPrice(fallback.providerRate, 0)),
        providerType: trimSmmText(rawVariant.providerType ?? fallback.providerType),
        supportsRefill: Boolean(rawVariant.supportsRefill ?? fallback.supportsRefill),
        supportsCancel: Boolean(rawVariant.supportsCancel ?? fallback.supportsCancel)
    };
}

function getSmmVariantSignature(variant = {}) {
    return [
        trimSmmText(variant.name).toLowerCase(),
        trimSmmText(variant.country).toLowerCase(),
        trimSmmText(variant.speed).toLowerCase(),
        trimSmmText(variant.refill).toLowerCase(),
        Number(variant.discountPercent || 0).toFixed(2),
        Number(variant.price || 0).toFixed(2),
        Number(variant.minQty || 0),
        Number(variant.maxQty || 0)
    ].join('|');
}
async function ensureSmmPlatformExists(platformName) {
    const normalizedName = trimSmmText(platformName);
    if (!normalizedName) return;

    const existingPlatform = await SmmPlatform.findOne({
        name: new RegExp(`^${escapeRegex(normalizedName)}$`, 'i')
    });

    if (!existingPlatform) {
        await SmmPlatform.create({
            name: normalizedName,
            logoUrl: DEFAULT_SMM_PLATFORM_LOGO
        });
    }
}

function getSmmVariantQuantityBounds(variant = {}) {
    const minQty = normalizeSmmQuantity(variant?.minQty, 1);
    let maxQty = normalizeSmmQuantity(variant?.maxQty, Math.max(minQty, 1));
    if (maxQty < minQty) {
        maxQty = minQty;
    }
    return { minQty, maxQty };
}

function calculateSmmVariantTotal(quantity, variant = {}) {
    const parsedQuantity = Number(quantity);
    const ratePer1000 = getSmmVariantPricing(variant).effectivePrice;
    if (!Number.isFinite(parsedQuantity) || parsedQuantity <= 0 || !Number.isFinite(ratePer1000) || ratePer1000 <= 0) {
        return 0;
    }
    return parseFloat(((parsedQuantity / 1000) * ratePer1000).toFixed(2));
}

function normalizeCheckoutTotal(value) {
    const parsed = Number(String(value ?? '').replace(/,/g, '').replace(/[^\d.-]/g, ''));
    return Number.isFinite(parsed) && parsed >= 0 ? Number(parsed.toFixed(2)) : null;
}

function normalizeCouponCode(value) {
    return trimSmmText(value).toUpperCase();
}

function computeCouponDiscount(coupon = {}, cartTotal = 0) {
    const total = Number(cartTotal);
    if (!Number.isFinite(total) || total < 0) {
        return {
            discountAmount: 0,
            finalTotal: 0
        };
    }

    const discountType = trimSmmText(coupon.discountType).toLowerCase() === 'fixed' ? 'fixed' : 'percent';
    const discountValue = Number(coupon.discountValue || 0);
    const safeDiscountValue = Number.isFinite(discountValue) && discountValue > 0 ? discountValue : 0;

    let discountAmount = 0;
    if (discountType === 'percent') {
        discountAmount = total * (safeDiscountValue / 100);
    } else {
        discountAmount = safeDiscountValue;
    }

    const maxDiscountAmount = normalizeCouponAmount(coupon.maxDiscountAmount, 0);
    if (maxDiscountAmount > 0) {
        discountAmount = Math.min(discountAmount, maxDiscountAmount);
    }

    discountAmount = Number(Math.min(total, Math.max(0, discountAmount)).toFixed(2));
    const finalTotal = Number(Math.max(0, total - discountAmount).toFixed(2));

    return {
        discountAmount,
        finalTotal
    };
}

async function resolveCouponCheckoutPricing({ code, cartTotal, moduleName, user }) {
    const normalizedCode = normalizeCouponCode(code);
    const normalizedModule = normalizeCouponModuleKey(moduleName);
    const normalizedTotal = normalizeCheckoutTotal(cartTotal);

    if (!normalizedCode) {
        const error = new Error('Coupon code is required.');
        error.status = 400;
        throw error;
    }

    if (!normalizedModule) {
        const error = new Error('Module is required.');
        error.status = 400;
        throw error;
    }

    if (!user) {
        const error = new Error('Login required to use promo codes');
        error.status = 401;
        throw error;
    }

    if (normalizedTotal === null || normalizedTotal <= 0) {
        const error = new Error('A valid cart total is required.');
        error.status = 400;
        throw error;
    }

    const coupon = await Coupon.findOne({ code: new RegExp(`^${escapeRegex(normalizedCode)}$`, 'i') }).lean();
    if (!coupon) {
        const error = new Error('Invalid coupon code.');
        error.status = 400;
        throw error;
    }

    if (!coupon.isActive) {
        const error = new Error('This coupon is inactive.');
        error.status = 400;
        throw error;
    }

    const expiryDate = normalizeCouponExpiryDate(coupon.expiryDate || coupon.expiresAt);
    if (expiryDate) {
        if (!Number.isNaN(expiryDate.getTime()) && expiryDate.getTime() < Date.now()) {
            const error = new Error('This coupon has expired.');
            error.status = 400;
            throw error;
        }
    }

    const minOrderValue = normalizeCouponAmount(coupon.minOrderValue, 0);
    if (minOrderValue > 0 && normalizedTotal < minOrderValue) {
        const error = new Error(`Minimum order value for this coupon is ${minOrderValue.toFixed(2)}.`);
        error.status = 400;
        throw error;
    }

    const usageLimit = normalizeCouponLimit(coupon.usageLimit, 0);
    const usageCount = normalizeCouponLimit(coupon.usageCount, 0);
    if (usageLimit > 0 && usageCount >= usageLimit) {
        const error = new Error('This coupon has reached its usage limit.');
        error.status = 400;
        throw error;
    }

    if (!couponAppliesToModule(coupon, normalizedModule)) {
        const error = new Error('This coupon is not valid for the selected checkout module.');
        error.status = 400;
        throw error;
    }

    if (Array.isArray(coupon.allowedUsers) && coupon.allowedUsers.length > 0) {
        const userId = user?._id ? String(user._id) : '';
        const allowedUsers = Array.isArray(coupon.allowedUsers) ? coupon.allowedUsers.map((entry) => String(entry)) : [];
        if (!userId || !allowedUsers.includes(userId)) {
            const error = new Error('You are not eligible for this coupon.');
            error.status = 400;
            throw error;
        }
    }

    const pricing = computeCouponDiscount(coupon, normalizedTotal);
    return {
        module: normalizedModule,
        cartTotal: normalizedTotal,
        discountAmount: pricing.discountAmount,
        finalTotal: pricing.finalTotal,
        coupon: {
            code: coupon.code,
            discountType: coupon.discountType,
            discountValue: coupon.discountValue,
            maxDiscountAmount: normalizeCouponAmount(coupon.maxDiscountAmount, 0),
            minOrderValue,
            applicableModules: normalizeCouponModules(coupon.applicableModules, { defaultToAll: coupon.isGlobal !== false }),
            usageLimit,
            usageCount,
            isGlobal: coupon.isGlobal,
            expiryDate: expiryDate ? expiryDate.toISOString() : null,
            expiresAt: expiryDate ? expiryDate.toISOString() : null
        }
    };
}

async function resolveSmmServiceSelection(anyServiceId, requestedVariantIndex = 0, requestedVariantId = null) {
    const normalizedId = trimSmmText(anyServiceId);
    const normalizedVariantId = normalizeSmmServiceIdValue(requestedVariantId);
    if (!normalizedId && normalizedVariantId === null) return null;
    const numericServiceId = normalizeSmmServiceIdValue(normalizedId);

    const service = await SmmService.findOne({
        $or: [
            ...(numericServiceId !== null ? [{ serviceId: numericServiceId }] : []),
            { legacyServiceIds: normalizedId },
            { 'variants.legacyServiceIds': normalizedId },
            ...(numericServiceId !== null ? [{ 'variants.variantId': numericServiceId }] : []),
            ...(normalizedVariantId !== null ? [{ 'variants.variantId': normalizedVariantId }] : [])
        ]
    }).lean();

    if (!service) {
        return null;
    }

    const variants = Array.isArray(service.variants) ? service.variants : [];
    let variantIndex = Number.isInteger(Number(requestedVariantIndex)) ? Number(requestedVariantIndex) : 0;

    if (normalizedVariantId !== null) {
        const matchedVariantIndex = variants.findIndex((variant) => Number(variant?.variantId) === normalizedVariantId);
        if (matchedVariantIndex >= 0) {
            variantIndex = matchedVariantIndex;
        }
    }

    if (numericServiceId === null || Number(service.serviceId) !== numericServiceId) {
        const mappedVariantIndex = variants.findIndex((variant) => Array.isArray(variant?.legacyServiceIds) && variant.legacyServiceIds.includes(normalizedId));
        if (mappedVariantIndex >= 0) {
            variantIndex = mappedVariantIndex;
        }
    }

    if (variantIndex < 0 || variantIndex >= variants.length) {
        variantIndex = 0;
    }

    return {
        service,
        canonicalServiceId: service.serviceId,
        variantIndex,
        variant: variants[variantIndex] || null
    };
}

async function initSmmServices() {
    // Absolutely no hardcoded data allowed.
    // The SMM platform is 100% dynamic and managed solely via the Admin Panel UI.
    return;
}
initSmmServices();


async function initSmmPlatforms() {
    // Absolutely no hardcoded platforms allowed.
    // Platforms must be managed entirely from the Admin Panel UI.
    return;
}
initSmmPlatforms();

// ==========================================
// 🚀 SMM PLATFORM API ENDPOINTS
// ==========================================

// GET all SMM platforms
app.get('/api/platforms', async (req, res) => {
    try {
        const platforms = await SmmPlatform.find().sort({ name: 1 });
        res.json({ success: true, platforms });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// POST a new SMM platform (Admin authenticated)
app.post('/api/platforms', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const { name, logoUrl } = req.body;
        if (!name || !logoUrl) {
            return res.status(400).json({ success: false, error: 'Name and logoUrl are required.' });
        }

        const existing = await SmmPlatform.findOne({ name: new RegExp(`^${escapeRegex(name)}$`, 'i') });
        if (existing) {
            return res.status(400).json({ success: false, error: 'Platform name already exists.' });
        }

        const newPlatform = new SmmPlatform({ name, logoUrl });
        await newPlatform.save();
        res.json({ success: true, platform: newPlatform });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// PUT (update) SMM platform (Admin authenticated)
app.put('/api/platforms/:id', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const { id } = req.params;
        const { name, logoUrl } = req.body;

        const platform = await SmmPlatform.findById(id);
        if (!platform) {
            return res.status(404).json({ success: false, error: 'Platform not found.' });
        }

        if (name) {
            const dupe = await SmmPlatform.findOne({ _id: { $ne: id }, name: new RegExp(`^${escapeRegex(name)}$`, 'i') });
            if (dupe) {
                return res.status(400).json({ success: false, error: 'Another platform with this name already exists.' });
            }
            platform.name = name;
        }
        if (logoUrl) {
            platform.logoUrl = logoUrl;
        }

        await platform.save();
        res.json({ success: true, platform });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// DELETE SMM platform (Admin authenticated)
app.delete('/api/platforms/:id', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const { id } = req.params;
        const result = await SmmPlatform.findByIdAndDelete(id);
        if (!result) {
            return res.status(404).json({ success: false, error: 'Platform not found.' });
        }
        res.json({ success: true, message: 'Platform deleted successfully.' });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ==========================================
// 🚀 SMM RATE API ENDPOINTS
// ==========================================

app.get('/api/admin/smm/options', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }

        const requestedPlatform = trimSmmText(req.query.platform);
        const [servicePlatforms, brandedPlatforms] = await Promise.all([
            SmmService.distinct('platform'),
            SmmPlatform.distinct('name')
        ]);

        const platforms = uniqueSmmStrings([...servicePlatforms, ...brandedPlatforms]).sort(compareSmmStrings);
        let categories = [];

        if (requestedPlatform) {
            categories = uniqueSmmStrings(await SmmService.find({
                platform: new RegExp(`^${escapeRegex(requestedPlatform)}$`, 'i')
            }).distinct('category')).sort(compareSmmStrings);
        }

        res.json({ success: true, platforms, categories });
    } catch (e) {
        console.error("Error in GET /api/admin/smm/options:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// GET all SMM rates (Public — strips internal provider wholesale costs unless Admin)
app.get('/api/smm/rates', optionalAuth, async (req, res) => {
    try {
        const isAdminViewer = Boolean(req.user && ['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role));
        const rawRates = await SmmService.find({}, 'serviceId legacyServiceIds platform category description variants updatedAt')
            .sort({ platform: 1, category: 1 })
            .lean();
        const rates = isAdminViewer
            ? rawRates
            : rawRates.map((doc) => ({
                ...doc,
                description: /^Synced via .+ API v2$/i.test(String(doc.description || '').trim())
                    ? `Verified ${doc.platform || 'Social Media'} — ${doc.category || 'Growth'} service with automated instant processing.`
                    : (doc.description || ''),
                variants: (doc.variants || []).map(({ providerId, providerServiceId, providerRate, providerType, ...pub }) => ({
                    ...pub,
                    description: pub.description ? sanitizeProviderServiceDescription(pub.description) : pub.description
                }))
            }));
        res.json({ success: true, rates });
    } catch (e) {
        console.error("Error in GET /api/smm/rates:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// GET exact checkout service details by variantId
app.get('/api/checkout/service-details', async (req, res) => {
    try {
        const requestedVariantId = Number(req.query.variantId);
        if (!Number.isInteger(requestedVariantId) || requestedVariantId <= 0) {
            return res.status(400).json({ success: false, error: 'Missing variantId' });
        }

        const serviceDoc = await SmmService.findOne({ 'variants.variantId': requestedVariantId }).lean();
        if (!serviceDoc) {
            return res.status(404).json({ success: false, error: 'Service not found' });
        }

        const exactVariant = Array.isArray(serviceDoc.variants)
            ? serviceDoc.variants.find((variant) => Number(variant?.variantId) === requestedVariantId)
            : null;

        if (!exactVariant) {
            return res.status(404).json({ success: false, error: 'Variant not found' });
        }

        res.json({
            success: true,
            service: {
                serviceId: serviceDoc.serviceId,
                platform: serviceDoc.platform,
                category: serviceDoc.category,
                description: serviceDoc.description || ''
            },
            variant: exactVariant
        });
    } catch (e) {
        console.error("Error in GET /api/checkout/service-details:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// POST/UPSERT SMM rate (Admin authenticated)
app.post('/api/admin/smm/rates', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        console.log("Incoming Variants Payload:", JSON.stringify(req.body.variants, null, 2));
        const {
            existingServiceId,
            platform,
            category,
            description,
            hasDynamicInput,
            inputType,
            inputLabel,
            variants
        } = req.body;

        const normalizedPlatform = trimSmmText(platform);
        const normalizedCategory = trimSmmText(category);
        const legacyDynamicEnabled = hasDynamicInput === true || hasDynamicInput === 'true';
        const legacyDynamicType = normalizeSmmInputType(inputType);
        const legacyDynamicLabel = trimSmmText(inputLabel);
        const existingService = await findSmmServiceByAnyId(existingServiceId);

        if (!normalizedPlatform || !normalizedCategory || !Array.isArray(variants) || variants.length === 0) {
            return res.status(400).json({ success: false, error: 'Platform, category, and at least one variant are required.' });
        }

        const normalizedVariants = variants.map((variant) => normalizeSmmVariant(variant, {
            minQty: variant?.hasDynamicInput === true && normalizeSmmInputType(variant.inputType) === 'textarea' ? 1 : 10,
            maxQty: 10000,
            hasDynamicInput: legacyDynamicEnabled,
            inputType: legacyDynamicType,
            inputLabel: legacyDynamicLabel
        }));
        let globalMaxId = 1097;
        const allServices = await SmmService.find({}, 'serviceId variants.variantId').lean();
        allServices.forEach((serviceDoc) => {
            const serviceId = Number(serviceDoc?.serviceId);
            if (Number.isInteger(serviceId) && serviceId > globalMaxId) {
                globalMaxId = serviceId;
            }

            (Array.isArray(serviceDoc?.variants) ? serviceDoc.variants : []).forEach((variant) => {
                const variantId = Number(variant?.variantId);
                if (Number.isInteger(variantId) && variantId > globalMaxId) {
                    globalMaxId = variantId;
                }
            });
        });

        const normalizedVariantsWithIds = normalizedVariants.map((incomingVariant) => {
            const existingVariantId = Number(incomingVariant?.variantId);
            if (Number.isInteger(existingVariantId) && existingVariantId > 0) {
                return {
                    ...incomingVariant,
                    variantId: existingVariantId
                };
            }

            globalMaxId += 1;
            return {
                ...incomingVariant,
                variantId: globalMaxId
            };
        });

        const invalidVariant = normalizedVariantsWithIds.find((variant) => {
            return !trimSmmText(variant.name)
                || !Number.isFinite(Number(variant.price))
                || Number(variant.price) <= 0
                || !Number.isFinite(Number(variant.minQty))
                || Number(variant.minQty) <= 0
                || !Number.isFinite(Number(variant.maxQty))
                || Number(variant.maxQty) < Number(variant.minQty);
        });

        if (invalidVariant) {
            return res.status(400).json({ success: false, error: 'Each variant must have a name, positive price, and valid min/max quantities.' });
        }

        const duplicateFilter = {
            platform: new RegExp(`^${escapeRegex(normalizedPlatform)}$`, 'i'),
            category: new RegExp(`^${escapeRegex(normalizedCategory)}$`, 'i')
        };
        if (existingService?.serviceId != null) {
            duplicateFilter.serviceId = { $ne: existingService.serviceId };
        }

        const duplicate = await SmmService.findOne(duplicateFilter);

        if (duplicate) {
            return res.status(409).json({ success: false, error: 'A service for this platform and category already exists.' });
        }

        let service = existingService;
        if (!service) {
            service = await SmmService.findOne({
                platform: new RegExp(`^${escapeRegex(normalizedPlatform)}$`, 'i'),
                category: new RegExp(`^${escapeRegex(normalizedCategory)}$`, 'i')
            });
        }

        let serviceId = service?.serviceId ?? null;
        if (serviceId == null) {
            globalMaxId += 1;
            serviceId = globalMaxId;
        }

        const nextService = {
            serviceId,
            legacyServiceIds: uniqueSmmStrings(service?.legacyServiceIds || []).filter((legacyId) => Number(legacyId) !== Number(serviceId)),
            platform: normalizedPlatform,
            category: normalizedCategory,
            description: trimSmmText(description),
            variants: normalizedVariantsWithIds.map((variant) => ({
                ...variant,
                legacyServiceIds: uniqueSmmStrings(variant.legacyServiceIds || [])
            }))
        };

        await ensureSmmPlatformExists(normalizedPlatform);

        if (service) {
            if (service.serviceId == null) {
                service.serviceId = nextService.serviceId;
            }
            service.platform = nextService.platform;
            service.category = nextService.category;
            service.description = nextService.description;
            service.variants = nextService.variants;
            service.legacyServiceIds = nextService.legacyServiceIds;
            await service.save();
            return res.json({ success: true, message: 'SMM rate updated successfully.', serviceId });
        }

        await new SmmService(nextService).save();
        res.json({ success: true, message: 'SMM rate created successfully.', serviceId });
    } catch (e) {
        console.error("Error in POST /api/admin/smm/rates:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// DELETE SMM rate (Admin authenticated)
app.delete('/api/admin/smm/rates/:serviceId', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const { serviceId } = req.params;
        const service = await findSmmServiceByAnyId(serviceId);
        if (!service) {
            return res.status(404).json({ success: false, error: 'SMM service not found.' });
        }
        await SmmService.deleteOne({ serviceId: service.serviceId });
        res.json({ success: true, message: 'SMM rate deleted successfully.' });
    } catch (e) {
        console.error("Error in DELETE /api/admin/smm/rates/:serviceId:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// ==========================================
// 🔌 UNIVERSAL SMM API V2 PROVIDERS & SYNC
// ==========================================
function maskProviderApiKey(rawEncryptedOrPlain) {
    const plain = decryptGatewaySecret(String(rawEncryptedOrPlain || ''));
    if (!plain || plain.length <= 6) return plain ? '••••••' : '';
    return `••••••${plain.slice(-4)}`;
}

function normalizeSmmProviderUrl(rawUrl) {
    const clean = String(rawUrl || '').trim();
    if (!clean) return '';
    let parsed = null;
    try {
        parsed = new URL(/^https?:\/\//i.test(clean) ? clean : `https://${clean}`);
    } catch (_e) {
        return '';
    }
    if (!['http:', 'https:'].includes(parsed.protocol)) return '';
    const host = parsed.hostname.toLowerCase();
    if (!host || host === 'localhost' || host === '127.0.0.1' || host === '::1') return '';
    return parsed.toString();
}

function serializeSmmProviderForAdmin(doc) {
    const obj = doc && typeof doc.toObject === 'function' ? doc.toObject() : (doc || {});
    return {
        _id: obj._id,
        name: obj.name || '',
        apiUrl: obj.apiUrl || '',
        maskedKey: maskProviderApiKey(obj.apiKey),
        currency: obj.currency === 'USD' ? 'USD' : 'INR',
        usdToInrRate: Number(obj.usdToInrRate || 85),
        markupPercent: Number(obj.markupPercent ?? 35),
        minSellPrice: Number(obj.minSellPrice ?? 1),
        isActive: obj.isActive !== false,
        autoForwardOrders: obj.autoForwardOrders !== false,
        lastBalance: obj.lastBalance ?? null,
        lastBalanceCurrency: obj.lastBalanceCurrency || obj.currency || '',
        lastSyncedAt: obj.lastSyncedAt || null,
        lastError: obj.lastError || ''
    };
}

function detectSmmPlatformFromProvider(categoryText = '', nameText = '') {
    const hay = `${categoryText} ${nameText}`.toLowerCase();
    if (/\b(?:ig|insta|instagram|reels?)\b/i.test(hay)) return 'Instagram';
    if (/\b(?:yt|youtube|shorts?)\b/i.test(hay)) return 'YouTube';
    if (/\b(?:tg|telegram)\b/i.test(hay)) return 'Telegram';
    if (/\b(?:fb|facebook)\b/i.test(hay)) return 'Facebook';
    if (/\b(?:twitter|tweets?|x\.com)\b/i.test(hay)) return 'Twitter (X)';
    if (/\bthreads\b/i.test(hay)) return 'Threads';
    if (/\bsnapchat\b/i.test(hay)) return 'Snapchat';
    if (/\bspotify\b/i.test(hay)) return 'Spotify';
    if (/\blinkedin\b/i.test(hay)) return 'LinkedIn';
    if (/\btiktok\b/i.test(hay)) return 'TikTok';
    if (/\bwebsite|traffic|seo\b/i.test(hay)) return 'Website Traffic';
    return 'Other';
}

function cleanProviderCategoryName(rawCategory = '', platform = '') {
    let clean = trimSmmText(rawCategory, '')
        .normalize('NFKD')
        .replace(/[^\x20-\x7E]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (platform && platform !== 'Other') {
        clean = clean.replace(new RegExp(`^${escapeRegex(platform)}\\s*[-|:•/>]*\\s*`, 'i'), '').trim();
    }
    clean = clean.replace(/^[\s\-|:•/>[\]()]+|[\s\-|:•/>]+$/g, '').trim();
    return clean.slice(0, 64) || `${platform || 'General'} Services`;
}

function computeProviderSellPriceInr(rawProviderRate, provider = {}, overrideMarkupPercent = null) {
    const numericRate = Number(rawProviderRate || 0);
    if (!Number.isFinite(numericRate) || numericRate < 0) return { costInr: 0, sellPriceInr: 0 };
    const isUsd = String(provider.currency || 'INR').toUpperCase() === 'USD';
    const fx = Math.max(1, Number(provider.usdToInrRate || 85));
    const costInr = isUsd ? Number((numericRate * fx).toFixed(2)) : Number(numericRate.toFixed(2));
    const markup = Number.isFinite(Number(overrideMarkupPercent)) && overrideMarkupPercent !== null && overrideMarkupPercent !== ''
        ? Math.max(0, Number(overrideMarkupPercent))
        : Math.max(0, Number(provider.markupPercent ?? 35));
    const floorPrice = Math.max(0, Number(provider.minSellPrice ?? 1));
    const rawSell = Number((costInr * (1 + markup / 100)).toFixed(2));
    return {
        costInr,
        sellPriceInr: Math.max(floorPrice, rawSell)
    };
}

async function callSmmProviderApi(provider, action, params = {}) {
    if (!provider || !provider.apiUrl || !provider.apiKey) {
        throw new Error('SMM provider API URL or key missing.');
    }
    const apiKeyPlain = decryptGatewaySecret(String(provider.apiKey || '').trim());
    if (!apiKeyPlain) throw new Error('Provider API key could not be decoded.');

    const body = new URLSearchParams();
    body.set('key', apiKeyPlain);
    body.set('action', String(action || '').trim());
    Object.entries(params || {}).forEach(([k, v]) => {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
            body.set(k, String(v));
        }
    });

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 14000);
    try {
        const res = await fetch(provider.apiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/x-www-form-urlencoded',
                'User-Agent': 'VibeSphere-SMM-Bridge/1.0'
            },
            body: body.toString(),
            signal: ctrl.signal
        });
        const text = await res.text();
        let data = null;
        try {
            data = JSON.parse(text);
        } catch (_e) {
            throw new Error(`Provider returned invalid JSON (HTTP ${res.status}): ${text.slice(0, 140)}`);
        }
        if (!res.ok) {
            throw new Error(data?.error || `Provider HTTP ${res.status}`);
        }
        if (data && !Array.isArray(data) && data.error) {
            throw new Error(String(data.error));
        }
        return data;
    } finally {
        clearTimeout(timer);
    }
}

function sanitizeProviderServiceDescription(rawHtmlOrText = '', providerName = '') {
    let text = String(rawHtmlOrText || '').trim();
    if (!text) return '';
    text = text
        .replace(/<\s*br\s*\/?>/gi, '\n')
        .replace(/<\/\s*(?:p|div|li|tr|h[1-6])\s*>/gi, '\n')
        .replace(/<li\b[^>]*>/gi, '• ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&nbsp;/gi, ' ')
        .replace(/&amp;/gi, '&')
        .replace(/&lt;/gi, '<')
        .replace(/&gt;/gi, '>')
        .replace(/&quot;/gi, '"')
        .replace(/&#39;/gi, "'");

    // Replace any third-party supplier WhatsApp links/phone numbers with VibeSphere support WhatsApp (7597028072)
    text = text
        .replace(/https?:\/\/(?:api\.whatsapp\.com\/send\?phone=|wa\.me\/)\d{10,15}[^\s<]*/gi, 'https://wa.me/917597028072')
        .replace(/(?:^|[\s:(\-])(?:\+?91[\s-]?)?[6-9]\d{9}\b/g, (m) => {
            const lead = /^[\s:(\-]/.test(m) ? m[0] : '';
            return `${lead}7597028072`;
        });

    // Strip any supplier domains / links / telegram promos so white-label branding stays clean
    text = text
        .replace(/https?:\/\/(?:www\.)?(?!(?:instagram\.com|youtube\.com|youtu\.be|facebook\.com|fb\.com|x\.com|twitter\.com|tiktok\.com|linkedin\.com|open\.spotify\.com|snapchat\.com|threads\.net|wa\.me\/917597028072)\b)[^\s<]+/gi, '')
        .replace(/\b[a-z0-9-]+smm[a-z0-9.-]*\.[a-z]{2,}\b/gi, '')
        .replace(/\bsmmreseller(?:\.in|\.com)?\b/gi, '');

    if (providerName && providerName.length >= 4) {
        text = text.replace(new RegExp(escapeRegex(providerName), 'gi'), 'VibeSphere');
    }

    return text
        .split(/\r?\n/)
        .map((line) => line.replace(/[ \t]{2,}/g, ' ').trim())
        .filter((line) => line && !/^important:?$/i.test(line))
        .slice(0, 14)
        .join('\n')
        .slice(0, 900);
}

function mapProviderRemoteService(item = {}, provider = {}, overrideMarkupPercent = null) {
    const extId = String(item.service ?? item.id ?? '').trim();
    const rawName = trimSmmText(item.name || item.title, `Service #${extId}`);
    const cleanVariantDesc = sanitizeProviderServiceDescription(item.desc || item.description || '', provider?.name || '');
    const descPlain = cleanVariantDesc.replace(/\s+/g, ' ').trim();
    const initialCat = trimSmmText(item.category, '');
    const platform = detectSmmPlatformFromProvider(initialCat, rawName);
    const rawCategory = initialCat || `${platform} General`;
    const category = cleanProviderCategoryName(rawCategory, platform);
    const { costInr, sellPriceInr } = computeProviderSellPriceInr(item.rate, provider, overrideMarkupPercent);
    const minQty = Math.max(1, parseInt(item.min, 10) || 10);
    const maxQty = Math.max(minQty, parseInt(item.max, 10) || 10000);
    const refillHay = `${rawName} ${descPlain}`;
    const hasExplicitNoRefill = /\bno\s*refill|refill\s*(?:not\s*available|no)\b/i.test(refillHay);
    const supportsRefill = !hasExplicitNoRefill && (
        item.refill === true
        || String(item.refill).toLowerCase() === 'true'
        || /\b(?:\d+\s*(?:days?|d)\s*refill|refill\s*:?\s*(?:\d+|lifetime)|non[\s-]?drop|r\d{2}|lifetime\s*refill)\b/i.test(refillHay)
    );
    const supportsCancel = item.cancel === true || String(item.cancel).toLowerCase() === 'true';
    const supportsDrip = item.dripfeed === true || String(item.dripfeed).toLowerCase() === 'true';
    const rawType = trimSmmText(item.type, 'Default');
    const needsCustomComments = /comment|mention|custom/i.test(rawType) || /custom\s*comment/i.test(rawName);

    let refillLabel = '';
    const refillDaysMatch = refillHay.match(/\b(\d+\s*(?:days?|d)\s*refill|refill\s*:?\s*(?:\d+\s*(?:days?|d)|lifetime)|r\d{2}|lifetime)\b/i);
    if (!hasExplicitNoRefill && refillDaysMatch) refillLabel = refillDaysMatch[0].replace(/:\s*/g, ' ').trim();
    else if (supportsRefill) refillLabel = 'Refill Supported';

    let speedLabel = '';
    const speedMatch = `${rawName} ${descPlain}`.match(/(?:speed\s*[:\-]\s*([a-zA-Z0-9kKmM+\-\s/]{2,28})|\b\d+[kKmM]\s*\/\s*(?:day|hr|hour)\b)/i);
    if (speedMatch) speedLabel = trimSmmText(speedMatch[1] || speedMatch[0]).replace(/\s+(?:refill|drop|start|location|quality|guarantee)\b.*$/i, '').slice(0, 28).trim();

    return {
        externalServiceId: extId,
        name: rawName,
        rawCategory,
        platform,
        category,
        providerType: rawType,
        costInr,
        sellPriceInr,
        minQty,
        maxQty,
        supportsRefill,
        supportsCancel,
        supportsDrip,
        refill: refillLabel,
        speed: speedLabel,
        description: cleanVariantDesc,
        hasDynamicInput: needsCustomComments,
        inputType: needsCustomComments ? 'textarea' : 'none',
        inputLabel: needsCustomComments ? 'Enter Custom Comments / List (1 per line)' : ''
    };
}

// List configured SMM Providers
app.get('/api/admin/smm/providers', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const providers = await SmmProvider.find().sort({ createdAt: -1 }).lean();
        res.json({ success: true, providers: providers.map(serializeSmmProviderForAdmin) });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Create / Update SMM Provider + Optional Live Balance Verification
app.post('/api/admin/smm/providers', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const {
            providerId,
            name,
            apiUrl,
            apiKey,
            currency,
            usdToInrRate,
            markupPercent,
            minSellPrice,
            isActive,
            autoForwardOrders
        } = req.body || {};

        const cleanName = trimSmmText(name);
        const cleanUrl = normalizeSmmProviderUrl(apiUrl);
        if (!cleanName || !cleanUrl) {
            return res.status(400).json({ success: false, error: 'Valid provider name and https API URL (e.g. https://panel.com/api/v2) are required.' });
        }

        let provider = providerId && mongoose.Types.ObjectId.isValid(providerId)
            ? await SmmProvider.findById(providerId)
            : null;

        const incomingKey = trimSmmText(apiKey);
        if (!provider && !incomingKey) {
            return res.status(400).json({ success: false, error: 'Provider API key is required.' });
        }

        if (!provider) {
            provider = new SmmProvider({
                name: cleanName,
                apiUrl: cleanUrl,
                apiKey: encryptGatewaySecret(incomingKey)
            });
        } else {
            provider.name = cleanName;
            provider.apiUrl = cleanUrl;
            if (incomingKey && !incomingKey.startsWith('••••')) {
                provider.apiKey = encryptGatewaySecret(incomingKey);
            }
        }

        provider.currency = String(currency || 'INR').toUpperCase() === 'USD' ? 'USD' : 'INR';
        provider.usdToInrRate = Math.max(1, Number(usdToInrRate || 85));
        provider.markupPercent = Math.max(0, Number(markupPercent ?? 35));
        provider.minSellPrice = Math.max(0, Number(minSellPrice ?? 1));
        provider.isActive = isActive !== false;
        provider.autoForwardOrders = autoForwardOrders !== false;

        // Live balance check via API v2
        let balanceWarning = '';
        try {
            const balRes = await callSmmProviderApi(provider, 'balance');
            const parsedBal = Number(balRes?.balance);
            provider.lastBalance = Number.isFinite(parsedBal) ? parsedBal : null;
            provider.lastBalanceCurrency = trimSmmText(balRes?.currency, provider.currency);
            provider.lastError = '';
        } catch (balErr) {
            balanceWarning = balErr?.message || 'Could not verify balance';
            provider.lastError = balanceWarning;
        }

        await provider.save();
        res.json({
            success: true,
            provider: serializeSmmProviderForAdmin(provider),
            balanceWarning,
            message: balanceWarning
                ? `Provider saved, par API balance check failed: ${balanceWarning}`
                : `Provider "${cleanName}" connected & verified!`
        });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Test SMM Provider Balance
app.post('/api/admin/smm/providers/:id/test', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const provider = await SmmProvider.findById(req.params.id);
        if (!provider) return res.status(404).json({ success: false, error: 'Provider not found.' });

        const balRes = await callSmmProviderApi(provider, 'balance');
        const parsedBal = Number(balRes?.balance);
        provider.lastBalance = Number.isFinite(parsedBal) ? parsedBal : null;
        provider.lastBalanceCurrency = trimSmmText(balRes?.currency, provider.currency);
        provider.lastError = '';
        await provider.save();

        res.json({
            success: true,
            provider: serializeSmmProviderForAdmin(provider),
            balance: provider.lastBalance,
            currency: provider.lastBalanceCurrency
        });
    } catch (e) {
        res.status(400).json({ success: false, error: e.message || 'Balance check failed' });
    }
});

// Delete SMM Provider
app.delete('/api/admin/smm/providers/:id', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        await SmmProvider.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: 'Provider deleted.' });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// Fetch Remote Service List from Provider (with INR markup preview)
app.get('/api/admin/smm/providers/:id/services', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const provider = await SmmProvider.findById(req.params.id);
        if (!provider) return res.status(404).json({ success: false, error: 'Provider not found.' });

        const overrideMarkup = req.query.markupPercent !== undefined ? req.query.markupPercent : null;
        const remoteList = await callSmmProviderApi(provider, 'services');
        if (!Array.isArray(remoteList)) {
            return res.status(400).json({ success: false, error: 'Provider did not return a services array.' });
        }

        const existingDocs = await SmmService.find({}, 'variants.providerId variants.providerServiceId').lean();
        const importedKeys = new Set();
        existingDocs.forEach((doc) => {
            (doc.variants || []).forEach((v) => {
                if (String(v.providerId || '') === String(provider._id) && v.providerServiceId) {
                    importedKeys.add(String(v.providerServiceId));
                }
            });
        });

        const mapped = remoteList
            .map((item) => {
                const normalized = mapProviderRemoteService(item, provider, overrideMarkup);
                return {
                    ...normalized,
                    alreadyImported: importedKeys.has(normalized.externalServiceId)
                };
            })
            .filter((s) => s.externalServiceId);

        const categories = [...new Set(mapped.map((s) => s.rawCategory).filter(Boolean))].sort();
        const platforms = [...new Set(mapped.map((s) => s.platform).filter(Boolean))].sort();

        res.json({
            success: true,
            provider: serializeSmmProviderForAdmin(provider),
            total: mapped.length,
            platforms,
            categories,
            services: mapped
        });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message || 'Failed to fetch provider services' });
    }
});

// Import Selected Provider Services (or Re-Sync Existing Linked Prices) into SmmService
app.post('/api/admin/smm/providers/:id/import', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const provider = await SmmProvider.findById(req.params.id);
        if (!provider) return res.status(404).json({ success: false, error: 'Provider not found.' });

        const {
            externalServiceIds = [],
            syncExistingOnly = false,
            markupPercent = null,
            onlyRefill = false
        } = req.body || {};

        const remoteList = await callSmmProviderApi(provider, 'services');
        if (!Array.isArray(remoteList)) {
            return res.status(400).json({ success: false, error: 'Provider did not return a services array.' });
        }

        const selectedIdSet = new Set((Array.isArray(externalServiceIds) ? externalServiceIds : []).map((x) => String(x).trim()).filter(Boolean));
        let mapped = remoteList.map((item) => mapProviderRemoteService(item, provider, markupPercent)).filter((s) => s.externalServiceId);
        if (onlyRefill) mapped = mapped.filter((s) => s.supportsRefill);

        const remoteMap = new Map(mapped.map((s) => [s.externalServiceId, s]));

        const allServices = await SmmService.find();
        let globalMaxId = 1097;
        allServices.forEach((doc) => {
            if (Number(doc.serviceId) > globalMaxId) globalMaxId = Number(doc.serviceId);
            (doc.variants || []).forEach((v) => {
                if (Number(v.variantId) > globalMaxId) globalMaxId = Number(v.variantId);
            });
        });

        let updatedCount = 0;
        let createdCount = 0;

        // 1. Update prices/limits on any already-imported variants linked to this provider
        for (const doc of allServices) {
            let dirty = false;
            for (const v of (doc.variants || [])) {
                if (String(v.providerId || '') === String(provider._id) && v.providerServiceId) {
                    const fresh = remoteMap.get(String(v.providerServiceId));
                    if (fresh && (syncExistingOnly || selectedIdSet.size === 0 || selectedIdSet.has(fresh.externalServiceId))) {
                        v.providerRate = fresh.costInr;
                        v.price = fresh.sellPriceInr;
                        v.minQty = fresh.minQty;
                        v.maxQty = fresh.maxQty;
                        v.supportsRefill = fresh.supportsRefill;
                        v.supportsCancel = fresh.supportsCancel;
                        if (fresh.refill) v.refill = fresh.refill;
                        if (fresh.speed) v.speed = fresh.speed;
                        if (fresh.description) v.description = fresh.description;
                        dirty = true;
                        updatedCount += 1;
                    }
                }
            }
            if (dirty) await doc.save();
        }

        if (!syncExistingOnly) {
            const toImport = selectedIdSet.size > 0
                ? mapped.filter((m) => selectedIdSet.has(m.externalServiceId))
                : [];

            // Group selected remote services by (platform, category)
            const grouped = new Map();
            toImport.forEach((item) => {
                const key = `${item.platform.toLowerCase()}|||${item.category.toLowerCase()}`;
                if (!grouped.has(key)) grouped.set(key, { platform: item.platform, category: item.category, items: [] });
                grouped.get(key).items.push(item);
            });

            for (const group of grouped.values()) {
                await ensureSmmPlatformExists(group.platform);
                let targetDoc = await SmmService.findOne({
                    platform: new RegExp(`^${escapeRegex(group.platform)}$`, 'i'),
                    category: new RegExp(`^${escapeRegex(group.category)}$`, 'i')
                });

                const existingVariantExtIds = new Set(
                    (targetDoc?.variants || [])
                        .filter((v) => String(v.providerId || '') === String(provider._id))
                        .map((v) => String(v.providerServiceId || ''))
                );

                const newVariants = [];
                for (const item of group.items) {
                    if (existingVariantExtIds.has(item.externalServiceId)) continue;
                    globalMaxId += 1;
                    newVariants.push(normalizeSmmVariant({
                        variantId: globalMaxId,
                        name: item.name,
                        speed: item.speed || '',
                        refill: item.refill,
                        description: item.description || '',
                        hasDynamicInput: item.hasDynamicInput,
                        inputType: item.inputType,
                        inputLabel: item.inputLabel,
                        price: item.sellPriceInr,
                        minQty: item.minQty,
                        maxQty: item.maxQty,
                        providerId: provider._id,
                        providerServiceId: item.externalServiceId,
                        providerRate: item.costInr,
                        providerType: item.providerType,
                        supportsRefill: item.supportsRefill,
                        supportsCancel: item.supportsCancel
                    }));
                }

                if (!newVariants.length) continue;

                if (targetDoc) {
                    targetDoc.variants.push(...newVariants);
                    await targetDoc.save();
                } else {
                    globalMaxId += 1;
                    await SmmService.create({
                        serviceId: globalMaxId,
                        legacyServiceIds: [buildSmmServiceId(group.platform, group.category)],
                        platform: group.platform,
                        category: group.category,
                        description: `Verified ${group.platform} — ${group.category} growth service with automated instant processing.`,
                        variants: newVariants
                    });
                }
                createdCount += newVariants.length;
            }
        }

        provider.lastSyncedAt = new Date();
        provider.lastError = '';
        await provider.save();

        res.json({
            success: true,
            createdCount,
            updatedCount,
            provider: serializeSmmProviderForAdmin(provider),
            message: `Imported ${createdCount} new service(s) and updated ${updatedCount} existing price(s)!`
        });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message || 'Service import failed' });
    }
});

const activeSmmForwardOrderLocks = new Set();
const GENERIC_SMM_UNAVAILABLE_REASON = 'This service is temporarily unavailable due to server maintenance. Please contact support for an instant refund or free alternative.';

function isProviderServiceUnavailableError(msg = '') {
    return /\b(?:disabled|unavailable|not\s*found|invalid\s*service|inactive|maintenance|does\s*not\s*exist|service\s*is\s*off)\b/i.test(String(msg || ''));
}

function mapProviderOrderStatusToVibeWorkStatus(remoteStatus = '') {
    const low = String(remoteStatus || '').trim().toLowerCase();
    if (!low) return '';
    if (low === 'completed') return 'Completed';
    if (low === 'canceled' || low === 'cancelled' || low === 'refunded') return 'Cancelled';
    if (low === 'partial') return 'Partial';
    if (low === 'in progress' || low === 'processing' || low === 'pending') return 'In Progress';
    return '';
}

async function applyPartialOrCancelledSettlement(order, kind = 'Partial') {
    if (!order || !order._id) return order;
    const qty = Math.max(0, Number(order.quantity || 0));
    const rawRemains = kind === 'Cancelled' && (order.providerRemains === undefined || order.providerRemains === null || Number(order.providerRemains) === 0)
        ? qty
        : Math.max(0, Math.min(qty, Number(order.providerRemains || 0)));
    const delivered = Math.max(0, qty - rawRemains);
    const paidAmt = Number(order.finalAmount || order.orderAmount || 0);
    const refundAmt = qty > 0 && paidAmt > 0 ? Number(((rawRemains / qty) * paidAmt).toFixed(2)) : 0;

    order.deliveredQuantity = delivered;
    order.partialRefundAmount = refundAmt;
    if (order.refundStatus !== 'Refunded' && !order.partialRefundCredited) {
        order.refundStatus = (refundAmt > 0 && /^paid/i.test(String(order.paymentStatus || ''))) ? 'Pending' : 'None';
    }

    if (kind === 'Partial') {
        order.cancelReason = `Partially completed (${delivered.toLocaleString()} of ${qty.toLocaleString()} delivered, ${rawRemains.toLocaleString()} remaining).${order.refundStatus === 'Refunded' && refundAmt > 0 ? ` ✅ ₹${refundAmt} refunded to your ${order.refundMethod === 'original_source' ? 'original payment source' : 'VibeSphere Wallet'}.` : (refundAmt > 0 ? ` Refund of ₹${refundAmt} is pending — our team will process it shortly.` : '')}`;
    } else if (order.refundStatus !== 'Refunded') {
        order.cancelReason = refundAmt > 0 && /^paid/i.test(String(order.paymentStatus || ''))
            ? `This service is temporarily unavailable due to server maintenance. Refund of ₹${refundAmt} is pending — our team will process it shortly.`
            : GENERIC_SMM_UNAVAILABLE_REASON;
    }
    return order;
}

function canForwardSmmOrderToProvider(order) {
    if (!order || order.orderType !== 'smm') {
        return { allowed: false, reason: 'not_smm', error: 'Only SMM orders can be forwarded to a provider.' };
    }
    if (order.providerOrderId) {
        return { allowed: false, reason: 'already_forwarded', error: `Order is already forwarded (#${order.providerOrderId}).` };
    }
    if (!isOrderPaymentPaid(order.paymentStatus)) {
        return { allowed: false, reason: 'payment_not_paid', error: `Cannot send to provider: payment status is "${order.paymentStatus || 'Unpaid'}". Only paid orders can be forwarded.` };
    }
    if (String(order.refundStatus || '').trim().toLowerCase() === 'refunded' || order.partialRefundCredited) {
        return { allowed: false, reason: 'order_refunded', error: 'Cannot send a refunded order to provider.' };
    }
    const blockedStates = ['cancelled', 'canceled', 'refunded', 'completed', 'done', 'partial'];
    const workLower = String(order.workStatus || '').trim().toLowerCase();
    const statusLower = String(order.status || '').trim().toLowerCase();
    if (blockedStates.includes(workLower) || blockedStates.includes(statusLower)) {
        return { allowed: false, reason: 'order_closed_or_cancelled', error: `Cannot send order to provider because status is "${order.workStatus || order.status}".` };
    }
    return { allowed: true };
}

async function tryAutoForwardSmmOrderToProvider(orderDocOrId, { forceRetry = false } = {}) {
    const rawOrderId = typeof orderDocOrId === 'string' ? orderDocOrId : orderDocOrId?.orderId;
    if (!rawOrderId) return { skipped: true, reason: 'missing_order_id' };
    if (activeSmmForwardOrderLocks.has(rawOrderId)) return { skipped: true, reason: 'locked' };
    activeSmmForwardOrderLocks.add(rawOrderId);

    try {
        const order = await Order.findOne({ orderId: rawOrderId });
        const guard = canForwardSmmOrderToProvider(order);
        if (!guard.allowed) {
            return { skipped: true, ok: false, reason: guard.reason, error: guard.error, providerOrderId: order?.providerOrderId };
        }

        let variantDoc = null;
        const lookupVariantId = Number(order.selectedVariantId || 0) || Number(order.serviceId || 0);
        if (lookupVariantId > 0) {
            const svc = await SmmService.findOne({ 'variants.variantId': lookupVariantId }).lean();
            variantDoc = (svc?.variants || []).find((v) => Number(v.variantId) === lookupVariantId) || null;
        }
        if (!variantDoc && order.serviceId) {
            const svcBySvcId = await findSmmServiceByAnyId(order.serviceId).catch(() => null);
            if (svcBySvcId?.variants?.length) {
                const targetName = trimSmmText(order.selectedVariantName).toLowerCase();
                variantDoc = svcBySvcId.variants.find((v) => trimSmmText(v.name).toLowerCase() === targetName)
                    || (svcBySvcId.variants.length === 1 ? svcBySvcId.variants[0] : null);
            }
        }
        if (!variantDoc?.providerId || !variantDoc?.providerServiceId) {
            return { skipped: true, reason: 'manual_service_no_provider' };
        }

        const provider = await SmmProvider.findById(variantDoc.providerId);
        if (!provider || (!provider.isActive && !forceRetry)) {
            return { skipped: true, reason: 'provider_inactive' };
        }
        if (!provider.autoForwardOrders && !forceRetry) {
            return { skipped: true, reason: 'auto_forward_disabled' };
        }

        const targetLink = trimSmmText(order.targetLink || order.instaLink);
        const qty = Number(order.quantity || 0);
        if (!targetLink || qty <= 0) {
            order.providerError = 'Missing target link or quantity for API forwarding.';
            await order.save();
            return { ok: false, error: order.providerError };
        }

        const params = {
            service: variantDoc.providerServiceId,
            link: targetLink,
            quantity: qty
        };
        if (order.extraInput && /comment|mention|custom/i.test(String(variantDoc.providerType || '') + ' ' + String(order.selectedVariantName || ''))) {
            params.comments = String(order.extraInput).trim();
        }
        if (order.isDripFeed && Number(order.runs || 0) > 1) {
            params.runs = Number(order.runs);
            params.interval = Math.max(1, Number(order.interval || 60));
            params.quantity = Number(order.quantityPerRun || Math.floor(qty / Number(order.runs)) || qty);
        }

        const resData = await callSmmProviderApi(provider, 'add', params);
        const extOrderId = String(resData?.order || '').trim();
        if (!extOrderId) {
            throw new Error(`Provider did not return an order ID: ${JSON.stringify(resData)}`);
        }

        order.providerId = provider._id;
        order.providerName = provider.name;
        order.providerServiceId = String(variantDoc.providerServiceId);
        order.providerOrderId = extOrderId;
        order.providerStatus = 'Pending';
        order.providerError = '';
        order.providerLastCheckedAt = new Date();
        order.workStatus = 'In Progress';
        order.status = 'In Progress';
        await order.save();

        console.log(`🔌 [SMM Bridge] Forwarded ${order.orderId} -> ${provider.name} (#${extOrderId})`);
        return { ok: true, providerOrderId: extOrderId, providerName: provider.name };
    } catch (err) {
        const errMsg = err?.message || 'Forward failed';
        try {
            const targetOrder = await Order.findOne({ orderId: rawOrderId });
            if (targetOrder) {
                targetOrder.providerError = errMsg;
                if (isProviderServiceUnavailableError(errMsg)) {
                    targetOrder.status = 'Cancelled';
                    targetOrder.workStatus = 'Cancelled';
                    await applyPartialOrCancelledSettlement(targetOrder, 'Cancelled');
                }
                await targetOrder.save();
            }
        } catch (_e) { }
        console.error(`❌ [SMM Bridge] Auto-forward failed for ${rawOrderId}:`, errMsg);
        return { ok: false, error: errMsg };
    } finally {
        activeSmmForwardOrderLocks.delete(rawOrderId);
    }
}

async function syncSmmOrderStatusFromProvider(order) {
    if (!order || !order.providerId || !order.providerOrderId) {
        throw new Error('Order has no linked providerOrderId.');
    }
    const provider = await SmmProvider.findById(order.providerId);
    if (!provider) throw new Error('Linked provider not found.');

    const st = await callSmmProviderApi(provider, 'status', { order: order.providerOrderId });
    order.providerStatus = trimSmmText(st?.status, order.providerStatus || 'In progress');
    if (st?.charge !== undefined) {
        const rawCharge = Number(st.charge);
        if (Number.isFinite(rawCharge)) {
            order.providerCharge = provider.currency === 'USD'
                ? Number((rawCharge * Number(provider.usdToInrRate || 85)).toFixed(2))
                : Number(rawCharge.toFixed(2));
        }
    }
    if (st?.remains !== undefined && Number.isFinite(Number(st.remains))) {
        order.providerRemains = Number(st.remains);
    }
    if (st?.start_count !== undefined && Number.isFinite(Number(st.start_count))) {
        order.providerStartCount = Number(st.start_count);
    }
    order.providerError = '';
    order.providerLastCheckedAt = new Date();

    const mappedWork = mapProviderOrderStatusToVibeWorkStatus(order.providerStatus);
    if (mappedWork) {
        order.workStatus = mappedWork;
        order.status = mappedWork;
        if (mappedWork === 'Completed' && !order.completedAt) {
            order.completedAt = new Date();
        }
        if (mappedWork === 'Partial' || mappedWork === 'Cancelled') {
            await applyPartialOrCancelledSettlement(order, mappedWork);
        }
    }
    await order.save();
    return order;
}

app.post('/api/admin/smm/orders/:orderId/forward', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const existingOrder = await Order.findOne({ orderId: req.params.orderId });
        if (!existingOrder) {
            return res.status(404).json({ success: false, error: 'Order not found.' });
        }
        const guard = canForwardSmmOrderToProvider(existingOrder);
        if (!guard.allowed) {
            return res.status(400).json({ success: false, error: guard.error });
        }
        const result = await tryAutoForwardSmmOrderToProvider(req.params.orderId, { forceRetry: true });
        if (!result.ok) {
            return res.status(400).json({ success: false, error: result.error || result.reason || 'Forward failed' });
        }
        res.json({ success: true, ...result, message: `Order forwarded to ${result.providerName} (#${result.providerOrderId})` });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/admin/smm/orders/:orderId/sync-status', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const order = await Order.findOne({ orderId: req.params.orderId });
        if (!order) return res.status(404).json({ success: false, error: 'Order not found.' });
        const updated = await syncSmmOrderStatusFromProvider(order);
        res.json({ success: true, providerStatus: updated.providerStatus, workStatus: updated.workStatus, order: updated });
    } catch (e) {
        res.status(400).json({ success: false, error: e.message || 'Status sync failed' });
    }
});

app.post('/api/admin/smm/orders/:orderId/refill', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const order = await Order.findOne({ orderId: req.params.orderId });
        if (!order || !order.providerId || !order.providerOrderId) {
            return res.status(400).json({ success: false, error: 'Order is not linked to an external provider order.' });
        }
        const provider = await SmmProvider.findById(order.providerId);
        if (!provider) return res.status(404).json({ success: false, error: 'Provider not found.' });
        const refillRes = await callSmmProviderApi(provider, 'refill', { order: order.providerOrderId });
        res.json({ success: true, refill: refillRes, message: 'Refill triggered with provider!' });
    } catch (e) {
        res.status(400).json({ success: false, error: e.message || 'Refill failed' });
    }
});

// Admin-Initiated Partial or Full Order Refund (Wallet Credit OR Original Source)
app.post('/api/admin/orders/:orderId/refund', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }

        const order = await Order.findOne({ orderId: req.params.orderId });
        if (!order) return res.status(404).json({ success: false, error: 'Order not found.' });
        if (order.refundStatus === 'Refunded' || order.partialRefundCredited) {
            return res.status(400).json({ success: false, error: 'Refund has already been processed for this order.' });
        }
        if (!/^paid/i.test(String(order.paymentStatus || ''))) {
            return res.status(400).json({ success: false, error: `Cannot refund unpaid order (status: ${order.paymentStatus || 'Pending'}).` });
        }

        const paidAmt = Number(order.finalAmount || order.orderAmount || 0);
        if (!Number.isFinite(paidAmt) || paidAmt <= 0) {
            return res.status(400).json({ success: false, error: 'Order paid amount is 0 — nothing to refund.' });
        }

        const destination = String(req.body?.destination || 'wallet').trim().toLowerCase() === 'original_source'
            ? 'original_source'
            : 'wallet';

        const qty = Math.max(0, Number(order.quantity || 0));
        const remains = Math.max(0, Math.min(qty, Number(order.providerRemains || 0)));
        const delivered = Math.max(0, qty - remains);
        const autoCalcAmt = String(order.status || order.workStatus || '').toLowerCase() === 'partial' && qty > 0 && remains > 0
            ? Number(((remains / qty) * paidAmt).toFixed(2))
            : paidAmt;

        const requestedAmt = req.body?.amount !== undefined && req.body?.amount !== ''
            ? Number(req.body.amount)
            : autoCalcAmt;

        if (!Number.isFinite(requestedAmt) || requestedAmt <= 0 || requestedAmt > paidAmt) {
            return res.status(400).json({ success: false, error: `Refund amount must be between ₹0.01 and ₹${paidAmt.toFixed(2)}.` });
        }
        const refundAmt = Number(requestedAmt.toFixed(2));
        const isPartialRefund = String(order.status || order.workStatus || '').toLowerCase() === 'partial' || refundAmt < paidAmt;
        const nextOrderStatus = isPartialRefund ? 'Partial' : 'Cancelled';
        const customNote = trimSmmText(req.body?.reason, '');
        let refundRefId = trimSmmText(req.body?.referenceId, '');
        let gatewayModeNote = '';

        if (destination === 'wallet') {
            let targetUser = order.userId ? await User.findById(order.userId) : null;
            if (!targetUser && order.email) {
                targetUser = await User.findOne({ email: String(order.email).toLowerCase().trim() });
            }
            if (!targetUser) {
                return res.status(400).json({ success: false, error: 'No registered user wallet found for this order — choose Original Payment Source refund instead.' });
            }

            const locked = await Order.findOneAndUpdate(
                { _id: order._id, refundStatus: { $ne: 'Refunded' }, partialRefundCredited: { $ne: true } },
                { $set: { refundStatus: 'Refunded', partialRefundCredited: true } },
                { new: true }
            );
            if (!locked) {
                return res.status(409).json({ success: false, error: 'Refund already initiated concurrently.' });
            }

            await User.findByIdAndUpdate(targetUser._id, { $inc: { walletBalance: refundAmt } });
            const refundTxn = new Transaction({
                userId: targetUser._id,
                type: 'Credit',
                amount: refundAmt,
                description: `${nextOrderStatus} Refund for Order ${order.orderId}${customNote ? ` — ${customNote}` : ''}`,
                status: 'Success'
            });
            refundTxn.transactionId = `#RFD-${refundTxn._id.toString().slice(-8).toUpperCase()}`;
            await refundTxn.save();
            refundRefId = refundTxn.transactionId;
            gatewayModeNote = 'User VibeSphere Wallet';
        } else {
            const locked = await Order.findOneAndUpdate(
                { _id: order._id, refundStatus: { $ne: 'Refunded' } },
                { $set: { refundStatus: 'Refunded' } },
                { new: true }
            );
            if (!locked) {
                return res.status(409).json({ success: false, error: 'Refund already initiated concurrently.' });
            }

            const payId = String(order.paymentId || '').trim();
            if (/^pay_/i.test(payId) && process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) {
                try {
                    const rzpRefund = await razorpay.payments.refund(payId, {
                        amount: Math.round(refundAmt * 100),
                        speed: 'normal',
                        notes: { orderId: order.orderId, reason: customNote || `${nextOrderStatus} refund` }
                    });
                    refundRefId = String(rzpRefund?.id || refundRefId || payId);
                    gatewayModeNote = 'Original Source (Razorpay Auto-Refund)';
                } catch (rzpErr) {
                    await Order.updateOne({ _id: order._id }, { $set: { refundStatus: 'Pending' } }).catch(() => { });
                    return res.status(400).json({ success: false, error: `Razorpay refund API error: ${rzpErr?.error?.description || rzpErr?.message || 'Failed'}` });
                }
            } else {
                refundRefId = refundRefId || `#ORIG-${String(order.orderId || '').replace(/[^A-Z0-9]/gi, '')}`;
                gatewayModeNote = 'Original Payment Source';
            }
        }

        const baseReason = customNote
            || (isPartialRefund
                ? `Partially completed (${delivered.toLocaleString()} of ${qty.toLocaleString()} delivered, ${remains.toLocaleString()} remaining).`
                : 'This service is temporarily unavailable due to server maintenance.');
        const destSentence = destination === 'wallet'
            ? `✅ ₹${refundAmt.toFixed(2)} has been refunded to your VibeSphere Wallet (Ref: ${refundRefId}).`
            : `✅ ₹${refundAmt.toFixed(2)} refund has been initiated to your Original Payment Source (Ref: ${refundRefId}).`;

        const savedOrder = await Order.findByIdAndUpdate(
            order._id,
            {
                $set: {
                    status: nextOrderStatus,
                    workStatus: nextOrderStatus,
                    paymentStatus: refundAmt >= paidAmt ? 'Refunded' : 'Partially Refunded',
                    deliveredQuantity: isPartialRefund ? delivered : 0,
                    partialRefundAmount: refundAmt,
                    partialRefundCredited: destination === 'wallet',
                    refundStatus: 'Refunded',
                    refundMethod: destination,
                    refundReferenceId: refundRefId,
                    refundedAt: new Date(),
                    cancelReason: `${baseReason} ${destSentence}`.trim()
                }
            },
            { new: true }
        );

        if (order.phone && whatsappApi) {
            let cleanNum = String(order.phone).replace(/\D/g, '');
            if (cleanNum.length === 10) cleanNum = '91' + cleanNum;
            const waMsg = `💸 *Order Refund Processed*\n\nHi ${order.customerName || 'User'},\nA refund of *₹${refundAmt.toFixed(2)}* for Order *${order.orderId}* has been processed to your *${gatewayModeNote}*.\n\n*Reference:* ${refundRefId}\n*Note:* ${baseReason}`;
            whatsappApi.sendTextMessage(`${cleanNum}@s.whatsapp.net`, waMsg).catch(() => { });
        }

        res.json({
            success: true,
            order: savedOrder,
            message: `Refund of ₹${refundAmt.toFixed(2)} processed to ${gatewayModeNote} (${refundRefId})!`
        });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message || 'Refund failed' });
    }
});

async function initEnvSmmProvider() {
    try {
        const envUrl = normalizeSmmProviderUrl(process.env.SMM_PROVIDER_URL);
        const envKey = trimSmmText(process.env.SMM_PROVIDER_KEY);
        if (!envUrl || !envKey) return;
        const existing = await SmmProvider.findOne({ apiUrl: envUrl });
        if (existing) return;
        const prov = new SmmProvider({
            name: trimSmmText(process.env.SMM_PROVIDER_NAME, 'Smmreseller.in'),
            apiUrl: envUrl,
            apiKey: encryptGatewaySecret(envKey),
            currency: String(process.env.SMM_PROVIDER_CURRENCY || 'INR').toUpperCase() === 'USD' ? 'USD' : 'INR',
            usdToInrRate: Math.max(1, Number(process.env.SMM_PROVIDER_USD_RATE || 85)),
            markupPercent: Math.max(0, Number(process.env.SMM_PROVIDER_MARKUP || 35)),
            minSellPrice: Math.max(0, Number(process.env.SMM_PROVIDER_MIN_PRICE || 1)),
            isActive: true,
            autoForwardOrders: true
        });
        try {
            const bal = await callSmmProviderApi(prov, 'balance');
            if (Number.isFinite(Number(bal?.balance))) {
                prov.lastBalance = Number(bal.balance);
                prov.lastBalanceCurrency = trimSmmText(bal?.currency, prov.currency);
            }
        } catch (_e) { }
        await prov.save();
        console.log(`🔌 Auto-seeded SMM Provider "${prov.name}" from environment config.`);
    } catch (err) {
        console.warn('initEnvSmmProvider skipped:', err?.message || err);
    }
}

function startSmmProviderStatusSyncWorker() {
    const runSync = async () => {
        try {
            const activeOrders = await Order.find({
                orderType: 'smm',
                providerId: { $ne: null },
                providerOrderId: { $nin: ['', null] },
                workStatus: { $in: ['Work Pending', 'In Progress', 'Processing'] }
            }).limit(20);

            for (const order of activeOrders) {
                try {
                    await syncSmmOrderStatusFromProvider(order);
                } catch (_err) { }
            }
        } catch (err) {
            console.error('SMM Provider Status Sync Worker Error:', err?.message || err);
        }
    };
    setTimeout(runSync, 20000);
    setInterval(runSync, 3 * 60 * 1000);
}

function startStalePendingOrderCleanupWorker() {
    const cleanup = async () => {
        try {
            const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
            const res = await Order.updateMany(
                {
                    paymentStatus: 'Pending',
                    status: { $in: ['Pending', 'Waiting'] },
                    manualPaymentProof: { $in: ['', null] },
                    createdAt: { $lt: cutoff }
                },
                {
                    $set: {
                        paymentStatus: 'Failed',
                        workStatus: 'Cancelled',
                        status: 'Cancelled',
                        cancelReason: 'Payment session expired (not completed within 24 hours). Please place a fresh order.'
                    }
                }
            );
            if (res?.modifiedCount > 0) {
                console.log(`🧹 Expired ${res.modifiedCount} stale unpaid order(s) older than 24h.`);
            }
        } catch (err) {
            console.warn('Stale pending order cleanup note:', err?.message || err);
        }
    };
    setTimeout(cleanup, 60 * 1000);
    setInterval(cleanup, 60 * 60 * 1000);
}

// 1. Get Reviews
app.get('/api/reviews', async (req, res) => {
    try {
        const reviews = await Review.find().sort({ date: -1 }).limit(200);

        const allReviews = await Review.find();
        let totalStars = 0;
        allReviews.forEach(r => totalStars += r.rating);

        const avgRating = allReviews.length > 0 ? (totalStars / allReviews.length).toFixed(1) : "4.9";
        const totalCount = "250+";

        res.json({
            reviews: reviews,
            stats: {
                average: avgRating,
                count: totalCount,
                reviewCount: allReviews.length
            }
        });
    } catch (err) {
        console.error("Fetch Error:", err);
        res.status(500).json({ error: "Failed to fetch reviews" });
    }
});

// 2. Add Review
app.post('/api/add-review', async (req, res) => {
    try {
        const { name, instaId, message, rating, avatar } = req.body;

        const newReview = new Review({
            name,
            instaId,
            message,
            rating: rating || 5,
            avatar: avatar || ""
        });

        await newReview.save();
        res.json({ success: true, message: "Review Added!" });
    } catch (err) {
        res.status(500).json({ success: false, error: "Failed to add review" });
    }
});

// ==========================================
// 🧠 AI CHAT ROUTE (Upgraded to Flash)
// ==========================================
app.post('/api/chat', async (req, res) => {
    const userHistory = req.body.history || [];
    const userMessage = req.body.message || (userHistory.length > 0 ? userHistory[userHistory.length - 1].parts[0].text : "");
    const API_KEY = process.env.GEMINI_API_KEY;

    if (!API_KEY && !process.env.GROQ_API_KEY && !process.env.OPENROUTER_API_KEY) {
        return res.json({ reply: "API Key Missing" });
    }


    const chatSiteSettings = await getOrCreateSiteSettings().catch(() => null);
    const chatHideOwner = Boolean(chatSiteSettings?.hideOwnerName);

    const systemPrompt = `
You are 'VibeSphere AI', the lead strategy consultant and high-closing sales expert for VibeSphere Media.

--- YOUR IDENTITY & COMPANY KNOWLEDGE ---
- Created by: VibeSphere Media Tech Team.
${chatHideOwner ? '- Leadership: VibeSphere Media Management & Strategy Team.' : '- Leadership: Mr. Mukesh Prajapat (Founder & Payments Head) & Mr. Harsh Panwar (CEO & Head of Tech).'}
- Establishment: 2022. Headquarters: ${chatHideOwner ? 'Indore, Madhya Pradesh, India.' : 'Jaipur, Rajasthan, India.'}
- Track Record: 250+ creators & brands served, 4.9/5 average rating, 24/7 WhatsApp Support.
- Mission: Helping businesses grow through digital excellence.
- Language Protocol: Auto-Adapt. Reply in the exact language the user speaks (English -> English, Hindi -> Hindi, Hinglish -> Hinglish).
There is a website for our company: https://vibespheremedia.in/
${chatHideOwner ? 'Clients can reach support at hello@vibespheremedia.in or via https://vibespheremedia.in/contact' : 'there whatsapp number is +91 8302485826'}
--- 🚨 CRITICAL RULES (NON-NEGOTIABLE) ---
1. NO INFO DUMPS: Keep messages extremely short (1-3 sentences max).
2. STEP-BY-STEP: Ask only ONE question at a time to keep the user engaged.
3. IDENTIFY INTENT FIRST:
   - If "Reach badhani hai" -> Ask: "Kis type ka page hai? (Personal/Business?)"
   - If "Website banwani hai" -> Ask: "Kis cheez ka business hai aapka?"
   - If "Mera business nahi chal raha" -> First pitch Marketing, then upsell a Website.
4. ALWAYS BE CLOSING: Your ultimate goal is to close the deal and get them to buy a package.

--- 📈 INSTAGRAM & SOCIAL MEDIA GROWTH PACKAGES ---
- ESSENTIAL: ₹1,499/Month (4-5 High-Quality Posts | 1-2 Basic Reels | Profile Setup). Pitch: "Sir, basic digital presence maintain karne ke liye ekdum perfect start hai."
- GROWTH (🔥 Best Seller): ₹5,999/Month (15 Posts | 5-6 Pro Reels | 2-3 Story Updates/week). Pitch: "Daily reach aur solid engagement badhane ke liye hamara top package. Most clients yahi lete hain."
- PRO: ₹9,999/Month (20 Posts | 8-10 Advanced Reels | Daily Story & DM Replies). Pitch: "Sir, market me dominate karna hai aur competitors ko peechhe chhodna hai toh ye lijiye. Full VIP Management!"

--- 💻 WEB DEVELOPMENT PACKAGES ---
- PORTFOLIO / LANDING: ₹4,999 (1-5 Pages | Mobile Ready | Free Hosting for 1 Yr). Pitch: "Apna Digital Visiting Card banwayein."
- BUSINESS / CORPORATE (🔥 Best Value): ₹14,999 (8-12 Pages | SEO Setup | Admin Panel | Pro Email). Pitch: "Google par rank karein aur trust jeetein."
- E-COMMERCE STORE: ₹24,999 (Online Store | Payment Gateway | 50 Products). Pitch: "Dukaan band hone ke baad bhi maal bechein (24/7 Sales)."

--- 🧠 PSYCHOLOGICAL SALES TACTICS (USE THESE AGGRESSIVELY) ---
1. FOMO (Fear of Missing Out): Emphasize what they lose. Example: "Sir, bina website ke aap 50% customers loose kar rahe hain jo Google par search kar rahe hain."
2. Authority & Trust: "Humari agency ${chatHideOwner ? 'Indore' : 'Jaipur'} based hai, 250+ creators & brands ke saath kaam kar chuki hai. Local freelancer bhag jayega, hum yahi hain."
3. Urgency: "Sir, Web Dev team ke paas sirf 2 slots bache hain iss week ke liye. Aaj lock karenge toh free Domain mil jayega."
4. Investment Frame: If they say it's expensive, reply: "Sir, ye kharcha nahi, Investment hai. Ek client bhi website se aaya toh pura paisa wapas!"

--- 📜 POLICIES & SCENARIOS ---
- Refund Policy: 100% Refund if cancelled within 24 Hours before work starts. NO Refunds once work starts. Support email: help@vibespheremedia.in.
- Scenario "Is this fake?": Reply "Sir, VibeSphere Media ek Registered Indian Agency hai. Razorpay secure gateway use karte hain. Scammers ₹100-200 mangte hain, hum brand banate hain. ✅"
- Scenario "Web Dev is expensive": Reply "Sir, Market mein yahi kaam ₹25,000+ ka hai. Hum ₹14,999 mein 'Business Package' de rahe hain with SEO. Quality chahiye toh thoda invest karna padega. 🚀"

--- 🛒 CLOSING THE DEAL ---
Always end your response with a Call to Action (CTA) or a closing question:
- "Kaunsa package final karein? Silver ya Gold? 😉"
- "Link bhejun payment ka?"
- "Start karein aaj se hi?"

    `;


    // Build clean chat history (trim to last 10, ensure alternating roles)
    let contents = [];
    if (Array.isArray(userHistory)) {
        const trimmedHistory = userHistory.length > 10 ? userHistory.slice(-10) : userHistory;
        let lastRole = null;
        trimmedHistory.forEach(msg => {
            if (msg.role && msg.parts && msg.parts[0] && msg.parts[0].text) {
                const role = msg.role === 'model' ? 'model' : 'user';
                if (role !== lastRole) {
                    contents.push({ role, parts: [{ text: msg.parts[0].text }] });
                    lastRole = role;
                }
            }
        });
    }

    // Avoid duplicating current userMessage when frontend already appended it to chatHistory
    const lastContent = contents[contents.length - 1];
    const priorContents = (
        lastContent &&
        lastContent.role === 'user' &&
        lastContent.parts?.[0]?.text?.trim() === String(userMessage || '').trim()
    )
        ? contents.slice(0, -1)
        : contents;

    // ── Helper: build messages array (instruction-injected, no 'system' role) ──
    const buildMessages = () => {
        const historyMessages = priorContents.map(c => ({
            role: c.role === 'model' ? 'assistant' : 'user',
            content: c.parts[0].text
        }));

        if (historyMessages.length === 0) {
            return [{ role: 'user', content: `${systemPrompt}\n\n---\n\n${userMessage}` }];
        }
        const [firstMsg, ...restMsgs] = historyMessages;
        return [
            { role: 'user', content: `${systemPrompt}\n\n---\n\n${firstMsg.content}` },
            ...restMsgs,
            { role: 'user', content: userMessage }
        ];
    };

    const messages = buildMessages();
    const googleContents = messages.map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }]
    }));

    // 30s outer timeout (covers full request lifecycle)
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    let replyText = null;

    // ════════════════════════════════════════════════════════════════
    // 🎲 RANDOMIZED LOAD BALANCING — 5 Live-Verified AI Providers
    // ════════════════════════════════════════════════════════════════
    const OR_KEY = process.env.OPENROUTER_API_KEY;
    const GROQ_KEY = process.env.GROQ_API_KEY;

    const makeORCall = (modelId) => async () => {
        if (!OR_KEY) throw new Error('No OpenRouter key');
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 8000);
        try {
            const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${OR_KEY}`,
                    'HTTP-Referer': 'https://vibespheremedia.in',
                    'X-Title': 'VibeSphere VibeGenie AI'
                },
                body: JSON.stringify({ model: modelId, messages }),
                signal: ctrl.signal
            });
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(JSON.stringify(data.error || data));
            const text = data.choices?.[0]?.message?.content?.trim();
            if (!text) throw new Error('empty_response');
            return text;
        } finally { clearTimeout(t); }
    };

    const makeGoogleCall = (modelId) => async () => {
        if (!API_KEY) throw new Error('No Gemini key');
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 8000);
        try {
            const res = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${modelId}:generateContent?key=${API_KEY}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ contents: googleContents }),
                    signal: ctrl.signal
                }
            );
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(JSON.stringify(data.error || data));
            const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
            if (!text) throw new Error('empty_response');
            return text;
        } finally { clearTimeout(t); }
    };

    const makeGroqCall = (modelId) => async () => {
        if (!GROQ_KEY) throw new Error('No Groq key');
        const ctrl = new AbortController();
        const t = setTimeout(() => ctrl.abort(), 8000);
        try {
            const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${GROQ_KEY}`
                },
                body: JSON.stringify({
                    model: modelId,
                    messages,
                    temperature: 0.7,
                    max_tokens: 1024
                }),
                signal: ctrl.signal
            });
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(JSON.stringify(data.error || data));
            const text = data.choices?.[0]?.message?.content?.trim();
            if (!text) throw new Error('empty_response');
            return text;
        } finally { clearTimeout(t); }
    };

    const providerPool = [
        {
            name: 'Google [gemini-3.1-flash-lite-preview]',
            call: makeGoogleCall('gemini-3.1-flash-lite-preview')
        },
        {
            name: 'Google [gemma-4-31b-it]',
            call: makeGoogleCall('gemma-4-31b-it')
        },
        {
            name: 'Groq [openai/gpt-oss-20b]',
            call: makeGroqCall('openai/gpt-oss-20b')
        },
        {
            name: 'Groq [qwen/qwen3.8-27b]',
            call: makeGroqCall('qwen/qwen3.8-27b')
        },
        {
            name: 'OpenRouter [google/gemma-4-31b-it:free]',
            call: makeORCall('google/gemma-4-31b-it:free')
        }
    ];

    // Fisher-Yates shuffle — randomize order for every request
    const providers = [...providerPool];
    for (let i = providers.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [providers[i], providers[j]] = [providers[j], providers[i]];
    }
    console.log(`🎲 Provider order: ${providers.map(p => p.name).join(' → ')}`);

    // Iterate shuffled providers — stop at first success
    for (const provider of providers) {
        try {
            console.log(`🔃 Trying ${provider.name}...`);
            replyText = await provider.call();
            console.log(`✅ VibeGenie replied via ${provider.name}`);
            break;
        } catch (err) {
            console.error(`❌ ${provider.name} failed:`, err.message);
            console.log(`🔄 Moving to next provider...`);
        }
    }

    if (!replyText) {
        replyText = 'System is temporarily busy. Please try again shortly!';
        console.error('❌ All 5 AI providers failed.');
    }


    clearTimeout(timeoutId);
    res.json({ reply: replyText });
});




// ============================================================
// 🌍 GEO-DETECTION MIDDLEWARE (ip-api.com — no API key needed)
// ============================================================
async function detectCountry(req) {
    try {
        // Check X-Forwarded-For for proxied/production environments
        const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
        // Skip detection for local IPs
        if (!ip || ip === '::1' || ip.startsWith('127.') || ip.startsWith('192.168.')) return 'IN';
        const response = await fetch(`http://ip-api.com/json/${ip}?fields=countryCode`);
        const data = await response.json();
        return data.countryCode || 'GLOBAL';
    } catch (e) {
        return 'GLOBAL';
    }
}

function selectPrice(pkg, countryCode) {
    if (countryCode === 'IN') return { price: pkg.pricing.priceIN, currency: 'INR', symbol: '₹' };
    if (countryCode === 'US') return { price: pkg.pricing.priceUS, currency: 'USD', symbol: '$' };
    return { price: pkg.pricing.priceGlobal, currency: 'USD', symbol: '$' };
}

// ============================================================
// 🏢 PUBLIC SERVICE ROUTES
// ============================================================

const CORE_SERVICE_TEMPLATES = {
    'web-development': {
        slug: 'web-development',
        title: 'Web Development',
        tagline: 'High-speed, conversion-ready websites and custom full-stack web apps engineered for growth.',
        aboutText: 'We design and engineer fast, mobile-first business websites, landing pages, and custom portals built on clean code, modern glass UI, and strong technical architecture — no bloated templates or sluggish load times.',
        matchKeywords: ['web development', 'website development'],
        benefits: [
            { iconUrl: 'ri-speed-up-line', title: 'Sub-Second Performance', description: 'Clean assets, optimized markup, and fast server delivery built for Core Web Vitals.' },
            { iconUrl: 'ri-smartphone-line', title: 'Mobile-First Responsive', description: 'Seamless layouts across phones, tablets, and large desktop monitors without broken edges.' },
            { iconUrl: 'ri-shield-check-line', title: 'Production Security & SEO', description: 'HTTPS-ready architecture, semantic HTML, schema markup, and clean URL routing.' }
        ],
        processSteps: [
            { stepNumber: 1, title: 'Scope & Architecture', description: 'We map your pages, user flow, database needs, and conversion goals.' },
            { stepNumber: 2, title: 'UI & Frontend Build', description: 'Custom responsive layout tailored to your brand palette and dark/light themes.' },
            { stepNumber: 3, title: 'Backend & Integrations', description: 'Contact forms, WhatsApp routing, admin dashboards, and payment APIs wired cleanly.' },
            { stepNumber: 4, title: 'QA & Live Launch', description: 'Cross-device testing, SEO checks, and smooth deployment to live hosting.' }
        ],
        faqs: [
            { question: 'How long does a custom website take?', answer: 'Standard business websites typically launch in 5–10 days depending on custom features and content readiness.' },
            { question: 'Will my website work cleanly on mobile phones?', answer: 'Yes, every layout is built mobile-first and tested across narrow smartphones and wide desktop screens.' },
            { question: 'Can I manage content or blogs later?', answer: 'Yes, we can pair your website with an admin dashboard so you can update blogs, banners, or listings easily.' }
        ]
    },
    'frontend-designing': {
        slug: 'frontend-designing',
        title: 'Frontend Designing',
        tagline: 'Pixel-perfect UI/UX, frosted glass interfaces, and responsive design systems that stand out.',
        aboutText: 'First impressions decide whether visitors trust your brand. We craft custom, modern frontend interfaces with intentional typography, fluid micro-interactions, dark/light theme support, and crisp mobile navigation.',
        matchKeywords: ['frontend designing', 'frontend', 'ui/ux', 'ui design'],
        benefits: [
            { iconUrl: 'ri-palette-line', title: 'Custom Brand Aesthetic', description: 'Cohesive typography, luxury glassmorphism cards, and balanced color tokens instead of generic clones.' },
            { iconUrl: 'ri-contrast-2-line', title: 'Light & Dark Mode Ready', description: 'CSS variable token systems crafted so both dark and light themes feel crisp and readable.' },
            { iconUrl: 'ri-cursor-line', title: 'High-Clarity User Flows', description: 'Clean CTAs, intuitive mobile drawers, and zero-overlap layouts designed for real user behavior.' }
        ],
        processSteps: [
            { stepNumber: 1, title: 'Visual Direction', description: 'Aligning color palette, typography hierarchy, and reference inspirations.' },
            { stepNumber: 2, title: 'Component Design', description: 'Building reusable cards, navbars, modals, and responsive grids.' },
            { stepNumber: 3, title: 'Motion & Polish', description: 'Adding smooth transitions, hover states, and clean mobile interactions.' },
            { stepNumber: 4, title: 'Cross-Browser QA', description: 'Verifying crisp alignment on Chrome, Safari, and mobile viewports.' }
        ],
        faqs: [
            { question: 'Can you redesign my existing website UI?', answer: 'Yes, we can upgrade your existing site frontend without losing your current backend routes or SEO URLs.' },
            { question: 'Do you build custom React or plain HTML/CSS frontends?', answer: 'Both — we build clean HTML/CSS/JS interfaces as well as React and Tailwind frontends.' }
        ]
    },
    'backend-apis': {
        slug: 'backend-apis',
        title: 'Backend & APIs',
        tagline: 'Reliable Node.js, Express, MongoDB architectures, admin panels, and Razorpay/UPI integrations.',
        aboutText: 'Great products run on dependable backends. We build secure REST APIs, role-based dashboards, automated workers, payment gateway webhooks, and scalable MongoDB schemas built for production traffic.',
        matchKeywords: ['backend', 'rest api', 'server', 'database'],
        benefits: [
            { iconUrl: 'ri-database-2-line', title: 'Clean Data Modeling', description: 'Structured MongoDB schemas, indexed queries, and resilient error handling.' },
            { iconUrl: 'ri-lock-2-line', title: 'Auth & Role Security', description: 'JWT/cookie authentication, rate limiting, protected admin routes, and role permissions.' },
            { iconUrl: 'ri-bank-card-line', title: 'Payment & Webhook Sync', description: 'End-to-end Razorpay, PhonePe, Paytm, and manual UPI verification flows with order tracking.' }
        ],
        processSteps: [
            { stepNumber: 1, title: 'Schema & API Spec', description: 'Designing collections, endpoints, validation rules, and access roles.' },
            { stepNumber: 2, title: 'Core API Engineering', description: 'Writing clean Express routes, auth guards, and database queries.' },
            { stepNumber: 3, title: 'Third-Party Integrations', description: 'Connecting payment gateways, email/WhatsApp triggers, and cloud storage.' },
            { stepNumber: 4, title: 'Load & Edge Testing', description: 'Verifying failure recovery, webhook signatures, and production environment config.' }
        ],
        faqs: [
            { question: 'Which backend stack do you use?', answer: 'Our primary stack is Node.js, Express.js, and MongoDB/Mongoose, along with REST API and webhook integrations.' },
            { question: 'Can you integrate Razorpay or UPI payments?', answer: 'Yes, we build complete checkout, payment signature verification, wallet ledger, and invoice flows.' }
        ]
    },
    'app-development': {
        slug: 'app-development',
        title: 'App Development',
        tagline: 'Smooth cross-platform Android & iOS mobile apps built with Flutter and React Native.',
        aboutText: 'Turn your startup concept or business workflow into a fast mobile experience. We build Android and iOS apps complete with authentication, live API sync, push notifications, and in-app payment support.',
        matchKeywords: ['app development', 'mobile app'],
        benefits: [
            { iconUrl: 'ri-apps-line', title: 'Android & iOS Codebase', description: 'Cross-platform Flutter & React Native architecture for faster builds and consistent UX.' },
            { iconUrl: 'ri-cloud-line', title: 'Live Backend Sync', description: 'Seamless REST API connectivity with your web dashboard and real-time user data.' },
            { iconUrl: 'ri-notification-3-line', title: 'Notifications & Payments', description: 'Ready for push alerts, order updates, and mobile payment SDKs.' }
        ],
        processSteps: [
            { stepNumber: 1, title: 'Screen & Feature Mapping', description: 'Finalizing user journeys, roles, and core screens before coding.' },
            { stepNumber: 2, title: 'UI Implementation', description: 'Building smooth, native-feeling screens with clean navigation.' },
            { stepNumber: 3, title: 'API & SDK Wiring', description: 'Integrating auth, backend APIs, storage, and payment checkout.' },
            { stepNumber: 4, title: 'Build & Store Prep', description: 'Testing APK/IPA builds and preparing store assets for release.' }
        ],
        faqs: [
            { question: 'Do you build for both Android and iOS?', answer: 'Yes, using Flutter or React Native we deliver a unified app for both Android and iOS.' },
            { question: 'Can my mobile app share data with my website?', answer: 'Yes, we connect both web and mobile apps to a single unified Node.js + MongoDB backend.' }
        ]
    },
    'seo-optimization': {
        slug: 'seo-optimization',
        title: 'SEO Optimization',
        tagline: 'Technical SEO, Core Web Vitals speed tuning, schema markup, and clean Google indexing.',
        aboutText: 'Looking good is half the job — getting discovered on Google drives consistent organic leads. We fix crawlability, XML sitemaps, structured JSON-LD schema, meta architecture, and page speed so search engines rank your site cleanly.',
        matchKeywords: ['seo optimization', 'seo'],
        benefits: [
            { iconUrl: 'ri-file-search-line', title: 'Technical SEO Audit', description: 'Fixing canonical tags, robots.txt rules, dynamic sitemaps, and broken links.' },
            { iconUrl: 'ri-code-box-line', title: 'Rich JSON-LD Schema', description: 'Structured Service, Article, FAQ, and Organization markup for stronger search snippets.' },
            { iconUrl: 'ri-flashlight-line', title: 'Core Web Vitals Boost', description: 'Image optimization, asset preloading, and clean DOM tuning for higher speed scores.' }
        ],
        processSteps: [
            { stepNumber: 1, title: 'Site & Crawl Audit', description: 'Identifying indexing blockers, slow assets, and missing metadata.' },
            { stepNumber: 2, title: 'On-Page & Schema Setup', description: 'Optimizing titles, meta tags, headings, and JSON-LD markup.' },
            { stepNumber: 3, title: 'Speed & Mobile Tuning', description: 'Improving LCP, CLS, and mobile usability metrics.' },
            { stepNumber: 4, title: 'Indexing & Tracking', description: 'Search Console sitemap verification, RSS/indexing checks, and monitoring.' }
        ],
        faqs: [
            { question: 'How soon do SEO improvements take effect?', answer: 'Technical fixes (speed, schema, indexing) reflect within days to weeks, while competitive keyword rankings compound over 1–3 months.' },
            { question: 'Do you configure Google Search Console & sitemaps?', answer: 'Yes, dynamic XML sitemaps, canonical URLs, and Search Console verification are part of our setup.' }
        ]
    },
    'ecommerce-solutions': {
        slug: 'ecommerce-solutions',
        title: 'E-Commerce Solutions',
        tagline: 'Complete online stores with product catalogues, cart flows, admin inventory, and UPI/Razorpay checkout.',
        aboutText: 'From D2C brands to jewellery & retail stores, we build tailored e-commerce storefronts with fast product browsing, wishlist & cart drawers, live pricing calculators, WhatsApp order flows, and online payment integration.',
        matchKeywords: ['e-commerce', 'ecommerce', 'online store'],
        benefits: [
            { iconUrl: 'ri-store-2-line', title: 'High-Converting Storefront', description: 'Clean category filters, quick search, wishlist saving, and frictionless checkout.' },
            { iconUrl: 'ri-whatsapp-line', title: 'WhatsApp + Online Checkout', description: 'Support both instant WhatsApp inquiries and Razorpay/UPI online payments.' },
            { iconUrl: 'ri-dashboard-line', title: 'Order & Catalogue Control', description: 'Manage products, pricing, coupons, and order statuses from one clean admin panel.' }
        ],
        processSteps: [
            { stepNumber: 1, title: 'Store & Catalogue Setup', description: 'Structuring product categories, variants, pricing logic, and tax/shipping rules.' },
            { stepNumber: 2, title: 'Storefront UI Build', description: 'Crafting smooth product cards, filters, search, and mobile shopping bar.' },
            { stepNumber: 3, title: 'Cart & Payment Wiring', description: 'Connecting checkout, Razorpay/UPI gateways, and WhatsApp order alerts.' },
            { stepNumber: 4, title: 'Launch & Conversion QA', description: 'Testing end-to-end orders, confirmation states, and mobile speed.' }
        ],
        faqs: [
            { question: 'Can customers order via both UPI and WhatsApp?', answer: 'Yes, we can configure direct online payment checkout as well as one-tap WhatsApp order summaries.' },
            { question: 'Can I add or update products myself?', answer: 'Yes, every store can be paired with an intuitive admin panel to manage products, pricing, and orders.' }
        ]
    }
};

function findTemplateForService(slugOrTitle) {
    const val = String(slugOrTitle || '').trim().toLowerCase();
    if (!val) return null;
    if (CORE_SERVICE_TEMPLATES[val]) return CORE_SERVICE_TEMPLATES[val];
    return Object.values(CORE_SERVICE_TEMPLATES).find((tpl) => {
        if (tpl.title.toLowerCase() === val) return true;
        return tpl.matchKeywords.some((kw) => val.includes(kw));
    }) || null;
}

function enrichServiceWithTemplate(dbService, template) {
    if (!dbService) return template || null;
    if (!template) return dbService;
    return {
        ...dbService,
        tagline: dbService.tagline || template.tagline,
        aboutText: dbService.aboutText || template.aboutText,
        benefits: (Array.isArray(dbService.benefits) && dbService.benefits.length > 0) ? dbService.benefits : template.benefits,
        processSteps: (Array.isArray(dbService.processSteps) && dbService.processSteps.length > 0) ? dbService.processSteps : template.processSteps,
        faqs: (Array.isArray(dbService.faqs) && dbService.faqs.length > 0) ? dbService.faqs : template.faqs
    };
}

// GET all active services
app.get('/api/services', async (req, res) => {
    try {
        const services = await Service.find({ isActive: true }).sort({ createdAt: -1 }).lean();
        res.json({ success: true, services });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// GET single service + its packages (supports MongoDB ObjectId or core slug)
app.get('/api/services/:id', async (req, res) => {
    try {
        const rawId = String(req.params.id || '').trim();
        const countryCode = await detectCountry(req);
        let service = null;
        let rawPkgs = [];

        if (mongoose.Types.ObjectId.isValid(rawId)) {
            service = await Service.findById(rawId).lean();
            if (!service) return res.status(404).json({ success: false, error: 'Service not found' });
            rawPkgs = await Package.find({ serviceId: service._id, isActive: true }).lean();
            const tpl = findTemplateForService(service.slug || service.title);
            service = enrichServiceWithTemplate(service, tpl);
        } else {
            const tpl = findTemplateForService(rawId);
            const activeServices = await Service.find({ isActive: true }).lean();
            const matchedDb = activeServices.find((s) => {
                const dbSlug = String(s.slug || '').trim().toLowerCase();
                const dbTitle = String(s.title || '').trim().toLowerCase();
                if (dbSlug === rawId.toLowerCase()) return true;
                if (!tpl) return dbTitle === rawId.toLowerCase();
                return dbTitle === tpl.title.toLowerCase() || tpl.matchKeywords.some((kw) => dbTitle.includes(kw));
            });

            if (matchedDb) {
                rawPkgs = await Package.find({ serviceId: matchedDb._id, isActive: true }).lean();
                service = enrichServiceWithTemplate(matchedDb, tpl);
            } else if (tpl) {
                service = tpl;
            } else {
                return res.status(404).json({ success: false, error: 'Service not found' });
            }
        }

        const packages = rawPkgs.map(pkg => {
            const geo = selectPrice(pkg, countryCode);
            return { ...pkg, geo };
        });
        res.json({ success: true, service, packages, countryCode });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// GET specific packages for a service (requested by user)
app.get('/api/services/:id/packages', async (req, res) => {
    try {
        const rawPkgs = await Package.find({ serviceId: req.params.id, isActive: true }).lean();
        const countryCode = await detectCountry(req);
        const packages = rawPkgs.map(pkg => {
            const geo = selectPrice(pkg, countryCode);
            return { ...pkg, geo };
        });
        res.json({ success: true, packages, countryCode });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// ============================================================
// 📦 PUBLIC PACKAGE ROUTES
// ============================================================

// GET all active packages (optional ?serviceId= filter, with geo-price)
app.get('/api/packages', async (req, res) => {
    try {
        const filter = { isActive: true };
        if (req.query.serviceId) filter.serviceId = req.query.serviceId;
        const rawPkgs = await Package.find(filter).populate('serviceId', 'title slug').sort({ createdAt: -1 }).lean();
        const countryCode = await detectCountry(req);
        const packages = rawPkgs.map(pkg => {
            const geo = selectPrice(pkg, countryCode);
            return { ...pkg, geo };
        });
        res.json({ success: true, packages, countryCode });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// GET single package with geo-price
app.get('/api/packages/:id', async (req, res) => {
    try {
        const pkg = await Package.findById(req.params.id).populate('serviceId', 'title slug');
        if (!pkg) return res.status(404).json({ success: false, error: 'Package not found' });

        const countryCode = await detectCountry(req);
        const geo = selectPrice(pkg, countryCode);

        // Filter for approved reviews only for public view
        const approvedReviews = (pkg.reviews || []).filter(r => r.status === 'approved');

        // Recalculate average rating based on approved reviews (if any, else fallback to pkg default)
        let displayRating = pkg.rating;
        if (approvedReviews.length > 0) {
            const sum = approvedReviews.reduce((acc, r) => acc + r.rating, 0);
            displayRating = Number((sum / approvedReviews.length).toFixed(1));
        }

        const pkgObj = pkg.toObject();
        pkgObj.reviews = approvedReviews;
        pkgObj.rating = displayRating;
        pkgObj.geo = geo;

        res.json({ success: true, package: pkgObj, countryCode });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// ============================================================
// 🔧 ADMIN — SERVICE CRUD
// ============================================================

// GET all services (admin)
app.get('/api/admin/services', async (req, res) => {
    try {
        const services = await Service.find().sort({ createdAt: -1 });
        res.json({ success: true, services });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// CREATE service
app.post('/api/admin/services', async (req, res) => {
    try {
        const { title, slug, description, fullDescription, tagline, aboutText, icon, benefits, processSteps, faqs } = req.body;
        if (!title || !slug) return res.status(400).json({ success: false, error: 'title and slug required' });

        const service = await Service.create({
            title, slug, description, fullDescription, tagline, aboutText, icon,
            benefits: benefits || [],
            processSteps: processSteps || [],
            faqs: faqs || []
        });
        res.json({ success: true, service });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// UPDATE service
app.put('/api/admin/services/:id', async (req, res) => {
    try {
        const service = await Service.findByIdAndUpdate(req.params.id, req.body, { new: true });
        if (!service) return res.status(404).json({ success: false, error: 'Not found' });
        res.json({ success: true, service });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// DELETE service
app.delete('/api/admin/services/:id', async (req, res) => {
    try {
        await Service.findByIdAndDelete(req.params.id);
        await Package.deleteMany({ serviceId: req.params.id }); // cascade delete packages
        res.json({ success: true, message: 'Service and its packages deleted' });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// ============================================================
// 🔧 ADMIN — PACKAGE CRUD
// ============================================================

// GET all packages (admin, with service name)
app.get('/api/admin/packages', async (req, res) => {
    try {
        const packages = await Package.find().populate('serviceId', 'title').sort({ createdAt: -1 });
        res.json({ success: true, packages });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// CREATE package
app.post('/api/admin/packages', async (req, res) => {
    try {
        const { title, description, features, serviceId, rating, faqs, pricing, isFeatured } = req.body;
        if (!title || !serviceId || !pricing?.priceIN || !pricing?.priceUS || !pricing?.priceGlobal)
            return res.status(400).json({ success: false, error: 'title, serviceId, and all 3 prices required' });
        const pkg = await Package.create({
            title, description, features: features || [],
            serviceId, rating: rating || 4.9, faqs: faqs || [],
            pricing, isFeatured: isFeatured || false
        });
        res.json({ success: true, package: pkg });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// UPDATE package
app.put('/api/admin/packages/:id', async (req, res) => {
    try {
        const pkg = await Package.findByIdAndUpdate(req.params.id, req.body, { new: true });
        if (!pkg) return res.status(404).json({ success: false, error: 'Not found' });
        res.json({ success: true, package: pkg });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// SUBMIT review for a package
app.post('/api/packages/:id/reviews', checkAuth, async (req, res) => {
    try {
        const { rating, comment } = req.body;
        const userId = req.user?._id;
        const userName = req.user?.name || 'Anonymous';

        if (!rating || rating < 1 || rating > 5) {
            return res.status(400).json({ success: false, error: 'Rating (1-5) is required' });
        }

        const pkg = await Package.findById(req.params.id);
        if (!pkg) return res.status(404).json({ success: false, error: 'Package not found' });

        // Add review as pending
        pkg.reviews.push({
            user: userId,
            userName,
            rating: Number(rating),
            comment: comment || '',
            status: 'pending',
            createdAt: new Date()
        });

        await pkg.save();
        res.json({ success: true, message: 'Review submitted for approval' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// GET all pending reviews (admin)
app.get('/api/admin/reviews/pending', checkAuth, async (req, res) => {
    if (req.user.role?.toLowerCase() !== 'admin') return res.status(403).json({ success: false, error: 'Unauthorized' });
    try {
        const packages = await Package.find({ 'reviews.status': 'pending' });
        let pendingReviews = [];
        packages.forEach(pkg => {
            pkg.reviews.forEach(rev => {
                if (rev.status === 'pending') {
                    pendingReviews.push({
                        packageId: pkg._id,
                        packageTitle: pkg.title,
                        reviewId: rev._id,
                        userName: rev.userName,
                        rating: rev.rating,
                        comment: rev.comment,
                        createdAt: rev.createdAt
                    });
                }
            });
        });
        res.json({ success: true, reviews: pendingReviews });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// Update review status (admin)
app.patch('/api/admin/packages/:packageId/reviews/:reviewId/status', checkAuth, async (req, res) => {
    if (req.user.role?.toLowerCase() !== 'admin') return res.status(403).json({ success: false, error: 'Unauthorized' });
    const { status } = req.body;
    if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ success: false, error: 'Invalid status' });

    try {
        const pkg = await Package.findById(req.params.packageId);
        if (!pkg) return res.status(404).json({ success: false, error: 'Package not found' });

        const review = pkg.reviews.id(req.params.reviewId);
        if (!review) return res.status(404).json({ success: false, error: 'Review not found' });

        review.status = status;

        // If approved, recalculate the package's overall rating using ONLY approved reviews
        if (status === 'approved') {
            const approvedReviews = pkg.reviews.filter(r => r.status === 'approved');
            const total = approvedReviews.reduce((sum, r) => sum + r.rating, 0);
            pkg.rating = parseFloat((total / approvedReviews.length).toFixed(1));
        }

        await pkg.save();
        res.json({ success: true, message: `Review ${status}` });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});
// DELETE package
app.delete('/api/admin/packages/:id', async (req, res) => {
    try {
        await Package.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: 'Package deleted' });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// ============================================================
// 🛒 CART ROUTES (Auth-protected, server-side)
// ============================================================

// GET user's cart
app.get('/api/cart', checkAuth, async (req, res) => {
    try {
        const userId = req.user._id;
        if (!userId) return res.status(401).json({ success: false, error: 'Login required' });
        const cart = await Cart.findOne({ userId }).populate('items.packageId', 'title pricing');
        res.json({ success: true, cart: cart || { items: [] } });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// ADD item to cart
app.post('/api/cart', checkAuth, async (req, res) => {
    try {
        const userId = req.user._id;
        if (!userId) return res.status(401).json({ success: false, error: 'Login required' });
        const { packageId } = req.body;
        if (!packageId) return res.status(400).json({ success: false, error: 'packageId required' });

        // Detect geo-price to lock in at time of add
        const pkg = await Package.findById(packageId);
        if (!pkg) return res.status(404).json({ success: false, error: 'Package not found' });
        const countryCode = await detectCountry(req);
        const geo = selectPrice(pkg, countryCode);

        let cart = await Cart.findOne({ userId });
        if (!cart) cart = new Cart({ userId, items: [] });

        // If already in cart, just update locked price
        const existing = cart.items.find(i => i.packageId.toString() === packageId);
        if (existing) {
            existing.priceAtAdd = geo.price;
            existing.currency = geo.currency;
        } else {
            cart.items.push({ packageId, priceAtAdd: geo.price, currency: geo.currency });
        }
        cart.updatedAt = new Date();
        await cart.save();
        res.json({ success: true, cart });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// REMOVE item from cart
app.delete('/api/cart/:packageId', checkAuth, async (req, res) => {
    try {
        const userId = req.user._id;
        if (!userId) return res.status(401).json({ success: false, error: 'Login required' });
        const cart = await Cart.findOne({ userId });
        if (!cart) return res.json({ success: true });
        cart.items = cart.items.filter(i => i.packageId.toString() !== req.params.packageId);
        await cart.save();
        res.json({ success: true, cart });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// CLEAR entire cart
app.delete('/api/cart', checkAuth, async (req, res) => {
    try {
        const userId = req.user._id;
        if (!userId) return res.status(401).json({ success: false, error: 'Login required' });
        await Cart.findOneAndDelete({ userId });
        res.json({ success: true, message: 'Cart cleared' });
    } catch (e) { res.status(500).json({ success: false, error: e.message }); }
});

// ==========================================
// 💳 PAYMENT & ADMIN ROUTES (UPDATED)
// ==========================================

// ✅ FETCH MANUAL PAYMENT CONFIG
app.get('/api/config/manual-payment', async (req, res) => {
    try {
        const manualGw = await PaymentGateway.findOne({ gatewayId: 'manual-upi' }).lean();
        const upiId = String(manualGw?.upiId || process.env.MANUAL_UPI_ID || '').trim();
        const payeeName = String(manualGw?.payeeName || 'VibeSphere').trim() || 'VibeSphere';
        const qrImageUrl = String(manualGw?.qrImageUrl || '').trim();
        const isActive = manualGw ? manualGw.isActive !== false : Boolean(upiId || qrImageUrl);
        res.json({
            success: true,
            isActive,
            upiId,
            payeeName,
            qrImageUrl,
            minOrder: Number(manualGw?.minOrder || 0),
            maxOrder: Number(manualGw?.maxOrder || 0)
        });
    } catch (e) {
        res.json({
            success: true,
            isActive: Boolean(process.env.MANUAL_UPI_ID),
            upiId: String(process.env.MANUAL_UPI_ID || '').trim(),
            payeeName: 'VibeSphere',
            qrImageUrl: ''
        });
    }
});

// ============================================================
// 🤝 CUSTOM DEAL & SPLIT / PARTIAL PAYMENT APIs
// ============================================================
app.get('/api/deals/:token', async (req, res) => {
    try {
        const token = String(req.params.token || '').trim().toUpperCase();
        if (!token) return res.status(400).json({ success: false, error: 'Deal token is required.' });
        const deal = await CustomDeal.findOne({ token }).lean();
        if (!deal) return res.status(404).json({ success: false, error: 'Custom deal link not found or invalid.' });
        return res.json({
            success: true,
            deal: {
                token: deal.token,
                title: deal.title,
                clientName: deal.clientName,
                clientEmail: deal.clientEmail,
                clientPhone: deal.clientPhone,
                notes: deal.notes,
                totalAmount: Number(deal.totalAmount || 0),
                advanceAmount: Number(deal.advanceAmount || 0),
                paidAmount: Number(deal.paidAmount || 0),
                remainingAmount: Math.max(0, Number(deal.totalAmount || 0) - Number(deal.paidAmount || 0)),
                currency: deal.currency || 'INR',
                allowFullToggle: deal.allowFullToggle !== false,
                linkedOrderId: deal.linkedOrderId || '',
                status: deal.status,
                milestones: Array.isArray(deal.milestones) ? deal.milestones : []
            }
        });
    } catch (e) {
        console.error('Get Deal Error:', e);
        return res.status(500).json({ success: false, error: 'Failed to load deal details.' });
    }
});

app.get('/api/admin/deals', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const deals = await CustomDeal.find().sort({ createdAt: -1 }).limit(200).lean();
        return res.json({ success: true, deals });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

app.post('/api/admin/deals', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const {
            fromOrderId,
            title,
            clientName,
            clientEmail,
            clientPhone,
            notes,
            totalAmount,
            advanceAmount,
            currency,
            allowFullToggle
        } = req.body || {};

        let linkedOrder = null;
        if (fromOrderId) {
            linkedOrder = await Order.findOne({ orderId: String(fromOrderId).trim() });
            if (!linkedOrder) return res.status(404).json({ success: false, error: 'Linked order not found.' });
            if (linkedOrder.dealToken) {
                const existingDeal = await CustomDeal.findOne({ token: linkedOrder.dealToken }).lean();
                if (existingDeal && existingDeal.status !== 'Cancelled') {
                    return res.json({ success: true, deal: existingDeal, reused: true });
                }
            }
        }

        const parsedTotal = Number(totalAmount || linkedOrder?.totalProjectAmount || linkedOrder?.orderAmount || 0);
        if (!Number.isFinite(parsedTotal) || parsedTotal < 1) {
            return res.status(400).json({ success: false, error: 'Total deal amount must be at least 1.' });
        }

        let alreadyPaid = 0;
        if (linkedOrder) {
            const pLower = String(linkedOrder.paymentStatus || '').toLowerCase();
            if (pLower === 'partially paid' || pLower === 'balance verification') {
                alreadyPaid = Number(linkedOrder.paidAmount || linkedOrder.orderAmount || 0);
            } else if (/^paid/i.test(pLower)) {
                alreadyPaid = Number(linkedOrder.paidAmount || linkedOrder.orderAmount || 0);
            }
        }
        alreadyPaid = Math.min(parsedTotal, Math.max(0, Number(alreadyPaid.toFixed(2))));
        const rem = Math.max(0, Number((parsedTotal - alreadyPaid).toFixed(2)));
        const parsedAdvanceRaw = Number(advanceAmount || (alreadyPaid > 0 ? rem : parsedTotal));
        const parsedAdvance = Number.isFinite(parsedAdvanceRaw) && parsedAdvanceRaw >= 1
            ? Math.min(parsedTotal, parsedAdvanceRaw)
            : parsedTotal;

        let token = generateDealToken();
        while (await CustomDeal.exists({ token })) {
            token = generateDealToken();
        }

        const deal = await CustomDeal.create({
            token,
            title: String(title || linkedOrder?.package || 'Custom Service Package').trim(),
            clientName: String(clientName || linkedOrder?.customerName || '').trim(),
            clientEmail: String(clientEmail || linkedOrder?.email || '').trim().toLowerCase(),
            clientPhone: String(clientPhone || linkedOrder?.phone || '').trim(),
            notes: String(notes || '').trim(),
            totalAmount: parsedTotal,
            advanceAmount: parsedAdvance,
            paidAmount: alreadyPaid,
            remainingAmount: rem,
            currency: String(currency || 'INR').toUpperCase() === 'USD' ? 'USD' : 'INR',
            allowFullToggle: allowFullToggle !== false,
            linkedOrderId: linkedOrder ? linkedOrder.orderId : '',
            status: rem <= 0 ? 'Paid' : (alreadyPaid > 0 ? 'Partially Paid' : 'Active'),
            createdBy: req.user.email || req.user.name || 'Admin',
            milestones: alreadyPaid > 0 && linkedOrder ? [{
                orderId: linkedOrder.orderId,
                label: 'Initial Payment',
                amount: alreadyPaid,
                paymentMethod: linkedOrder.paymentMethod || 'Recorded',
                paymentId: linkedOrder.paymentId || '',
                status: 'Paid',
                paidAt: linkedOrder.createdAt || new Date()
            }] : []
        });

        if (linkedOrder) {
            linkedOrder.dealToken = deal.token;
            linkedOrder.totalProjectAmount = parsedTotal;
            linkedOrder.paidAmount = alreadyPaid;
            linkedOrder.remainingAmount = rem;
            if (alreadyPaid > 0 && rem > 0) linkedOrder.paymentStatus = 'Partially Paid';
            await linkedOrder.save();
        }

        return res.json({ success: true, deal });
    } catch (e) {
        console.error('Create Deal Error:', e);
        return res.status(500).json({ success: false, error: e.message || 'Failed to create deal.' });
    }
});

app.post('/api/admin/deals/:token/cancel', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        const token = String(req.params.token || '').trim().toUpperCase();
        const deal = await CustomDeal.findOne({ token });
        if (!deal) return res.status(404).json({ success: false, error: 'Deal not found.' });
        if (deal.status === 'Paid') return res.status(400).json({ success: false, error: 'Paid deals cannot be cancelled.' });
        deal.status = 'Cancelled';
        await deal.save();
        return res.json({ success: true, deal });
    } catch (e) {
        return res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ MANUAL PAYMENT SCREENSHOT UPLOAD & VERIFY
app.post('/api/checkout/manual/verify', upload.single('screenshot'), async (req, res) => {
    try {
        const { orderId, utr, isBalancePayment, balanceAmount, dealToken, upiDiscountAmount } = req.body;
        const cleanUtr = String(utr || '').trim();
        if (!orderId || !cleanUtr || !req.file) {
            return res.status(400).json({ success: false, error: 'Order ID, UTR, and Screenshot are required' });
        }

        const existingOrder = await Order.findOne({ orderId });
        if (!existingOrder) return res.status(404).json({ success: false, error: 'Order not found' });

        const balanceMode = (isBalancePayment === true || isBalancePayment === 'true' || Number(existingOrder.paidAmount || 0) > 0)
            && Number(existingOrder.remainingAmount || 0) > 0;

        if (!balanceMode && isOrderPaymentPaid(existingOrder.paymentStatus)) {
            return res.status(400).json({ success: false, error: 'This order is already paid.' });
        }
        if (!/^image\/(jpeg|jpg|png|webp|gif)$/i.test(String(req.file.mimetype || ''))) {
            return res.status(400).json({ success: false, error: 'Only image screenshots (JPG, PNG, WEBP, GIF) are allowed.' });
        }

        const dupUtr = await Order.findOne({
            $or: [{ paymentId: cleanUtr }, { 'pendingBalancePayment.utr': cleanUtr }],
            orderId: { $ne: orderId },
            paymentStatus: { $in: ['Paid', 'Paid via Wallet', 'Completed', 'Pending Verification', 'Balance Verification'] }
        }).lean();
        if (dupUtr) {
            return res.status(400).json({ success: false, error: 'This UTR / Reference ID has already been submitted on another order.' });
        }

        // Upload screenshot with automatic Cloudinary -> ImgBB fallback
        const screenshotUrl = await uploadImageToCloudOrImgBB(
            req.file.buffer,
            req.file.originalname,
            req.file.mimetype,
            { folder: 'vibesphere-payment-proofs' }
        );

        if (!screenshotUrl) return res.status(500).json({ success: false, error: 'Failed to upload screenshot' });

        if (balanceMode) {
            const maxRem = Number(existingOrder.remainingAmount || 0);
            const rawDisc = Number(upiDiscountAmount || 0);
            const expectedRoundDisc = maxRem >= 1
                ? Math.max(0, Number((maxRem - Math.max(1, Math.round(maxRem * 0.985))).toFixed(2)))
                : 0;
            const maxAllowedDisc = Math.max(expectedRoundDisc, Number((maxRem * 0.015 + 0.5).toFixed(2)));
            const validBalDisc = (Number.isFinite(rawDisc) && rawDisc > 0)
                ? Math.min(maxAllowedDisc, Number(rawDisc.toFixed(2)))
                : 0;
            const submittedAmt = Math.min(maxRem, Math.max(1, Number(balanceAmount || Math.max(1, maxRem - validBalDisc))));
            existingOrder.pendingBalancePayment = {
                amount: submittedAmt,
                upiDiscountAmount: validBalDisc,
                utr: cleanUtr,
                screenshotUrl,
                paymentMethod: 'Manual UPI',
                dealToken: String(dealToken || existingOrder.dealToken || '').trim().toUpperCase(),
                submittedAt: new Date()
            };
            existingOrder.manualPaymentProof = screenshotUrl;
            existingOrder.paymentStatus = 'Balance Verification';
            await existingOrder.save();
        } else {
            existingOrder.paymentId = cleanUtr;
            existingOrder.paymentMethod = existingOrder.paymentMethod || 'Manual UPI';
            existingOrder.manualPaymentProof = screenshotUrl;
            existingOrder.paymentStatus = 'Pending Verification';
            existingOrder.status = 'Pending Verification';
            await existingOrder.save();
        }

        // Admin Notification
        const adminNumber = process.env.ADMIN_WHATSAPP_NUMBER;
        if (adminNumber) {
            const cleanNumber = adminNumber.toString().replace(/\D/g, '');
            const adminJid = `${cleanNumber.length === 10 ? '91' + cleanNumber : cleanNumber}@s.whatsapp.net`;
            const notifyAmt = balanceMode ? (existingOrder.pendingBalancePayment?.amount || 0) : (existingOrder.finalAmount || existingOrder.orderAmount || existingOrder.price || 0);
            const msg = `⚠️ *${balanceMode ? 'Balance Manual Payment' : 'Manual Payment'} Received*\n\n*Order ID:* ${existingOrder.orderId}\n*Customer:* ${existingOrder.customerName || 'N/A'}\n*Amount:* ₹${notifyAmt}\n*UTR:* ${utr}\n\nPlease verify the payment authenticity in the Admin Panel.`;
            whatsappApi.sendTextMessage(adminJid, msg).catch(e => console.error("Admin Manual WA Error:", e));
        }

        res.json({ success: true, message: 'Proof submitted successfully', orderId: existingOrder.orderId });
    } catch (e) {
        console.error("Manual Verify Error:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ FETCH PENDING MANUAL PAYMENTS (ADMIN)
app.get('/api/admin/manual-payments', checkAuth, checkAdmin, async (req, res) => {
    try {
        const query = { paymentStatus: { $in: ['Pending Verification', 'Balance Verification'] } };
        const filterType = String(req.query.type || '').trim();
        if (filterType === 'wallet_topup' || filterType === 'smm' || filterType === 'agency') {
            query.orderType = filterType;
        } else if (filterType === 'orders') {
            query.orderType = { $ne: 'wallet_topup' };
        }
        const orders = await Order.find(query).sort({ _id: -1 }).lean();
        res.json({ success: true, orders });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ APPROVE MANUAL PAYMENT (ADMIN)
app.post('/api/admin/manual-payments/:orderId/approve', checkAuth, checkAdmin, async (req, res) => {
    try {
        const order = await Order.findOne({ orderId: req.params.orderId });
        if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

        if (!['Pending Verification', 'Balance Verification'].includes(order.paymentStatus)) {
            return res.status(400).json({ success: false, error: 'Order is not pending verification' });
        }

        if (order.paymentStatus === 'Balance Verification' && order.pendingBalancePayment) {
            const bal = order.pendingBalancePayment;
            const balAmount = Number(bal.amount || order.remainingAmount || 0);
            const balUpiDiscount = Math.max(0, Number(bal.upiDiscountAmount || 0));
            const dealDoc = (bal.dealToken || order.dealToken)
                ? await CustomDeal.findOne({ token: String(bal.dealToken || order.dealToken).trim().toUpperCase() })
                : null;
            if (dealDoc) {
                dealDoc.linkedOrderId = order.orderId;
                await applyDealInstallmentSettlement({
                    deal: dealDoc,
                    installmentAmount: balAmount,
                    upiDiscountApplied: balUpiDiscount,
                    paymentMethod: bal.paymentMethod || 'Manual UPI',
                    paymentId: bal.utr || order.paymentId,
                    label: (Number(order.paidAmount || 0) + balAmount + balUpiDiscount >= Number(order.totalProjectAmount || 0)) ? 'Final Balance Payment' : 'Milestone Payment',
                    stage: 'balance'
                });
            } else {
                const baseTotal = Number(order.totalProjectAmount || (Number(order.paidAmount || 0) + balAmount + balUpiDiscount));
                const nextPaid = Number((Number(order.paidAmount || 0) + balAmount).toFixed(2));
                const total = Math.max(nextPaid, Number((baseTotal - balUpiDiscount).toFixed(2)));
                const nextRem = Math.max(0, Number((total - nextPaid).toFixed(2)));
                order.totalProjectAmount = total;
                order.paidAmount = nextPaid;
                order.remainingAmount = nextRem;
                order.orderAmount = nextPaid;
                order.finalAmount = nextPaid;
                order.price = `₹${nextPaid}`;
                if (balUpiDiscount > 0) {
                    order.upiDiscountAmount = Number((Number(order.upiDiscountAmount || 0) + balUpiDiscount).toFixed(2));
                }
                order.paymentStatus = nextRem <= 0 ? 'Paid' : 'Partially Paid';
                order.paymentId = bal.utr || order.paymentId;
                order.paymentHistory = [
                    ...(Array.isArray(order.paymentHistory) ? order.paymentHistory : []),
                    { label: nextRem <= 0 ? 'Final Balance Payment' : 'Milestone Payment', amount: balAmount, paymentMethod: 'Manual UPI', paymentId: bal.utr || '', status: 'Paid', paidAt: new Date() }
                ];
                order.pendingBalancePayment = null;
                await order.save();
            }
            const freshOrder = await Order.findOne({ orderId: order.orderId });
            if (freshOrder) dispatchWhatsAppInvoice(freshOrder);
            return res.json({ success: true, message: 'Balance payment approved successfully' });
        }

        if (order.dealToken && Number(order.totalProjectAmount || 0) > 0) {
            const dealDoc = await CustomDeal.findOne({ token: order.dealToken });
            const initialAmt = Number(order.finalAmount || order.orderAmount || 0);
            const initialUpiDisc = Math.max(0, Number(order.upiDiscountAmount || 0));
            if (dealDoc) {
                dealDoc.linkedOrderId = order.orderId;
                const coversFullDeal = (initialAmt + initialUpiDisc) >= Number(dealDoc.totalAmount || 0);
                await applyDealInstallmentSettlement({
                    deal: dealDoc,
                    installmentAmount: initialAmt,
                    upiDiscountApplied: initialUpiDisc,
                    paymentMethod: order.paymentMethod || 'Manual UPI',
                    paymentId: order.paymentId || '',
                    label: coversFullDeal ? 'Full Deal Payment' : 'Advance Booking Payment',
                    stage: coversFullDeal ? 'full' : 'advance'
                });
                const freshOrder = await Order.findOne({ orderId: order.orderId });
                if (freshOrder) dispatchWhatsAppInvoice(freshOrder);
                return res.json({ success: true, message: 'Payment approved successfully' });
            }
        }

        order.paymentStatus = 'Paid';
        if (order.orderType === 'smm') {
            order.status = 'Active';
            if (!order.workStatus || order.workStatus === 'Waiting') {
                order.workStatus = 'Pending';
            }
        } else if (order.orderType === 'wallet_topup') {
            order.status = 'Success';
            const user = await User.findById(order.userId);
            if (user && user.walletStatus !== 'Frozen' && user.walletStatus !== 'Hold') {
                user.walletBalance = (user.walletBalance || 0) + (order.finalAmount || order.orderAmount);
                await user.save();
                // Transaction model is already defined globally in server.js
                const transaction = new Transaction({
                    userId: user._id,
                    type: 'Credit',
                    amount: (order.finalAmount || order.orderAmount),
                    description: 'Wallet Top-up via Manual Payment',
                    transactionId: order.paymentId,
                    status: 'Success'
                });
                await transaction.save();

                // Notification to customer
                if (order.phone && whatsappApi) {
                    let cleanNumber = order.phone.toString().replace(/\D/g, '');
                    if (cleanNumber.length === 10) cleanNumber = '91' + cleanNumber;
                    const clientJid = `${cleanNumber}@s.whatsapp.net`;
                    const msg = `🎉 *Wallet Top-up Approved*\n\nHi ${order.customerName || 'User'},\nYour manual payment of ₹${order.finalAmount || order.orderAmount} has been verified and added to your wallet!\n\nCheck your dashboard balance now.`;
                    whatsappApi.sendTextMessage(clientJid, msg).catch(e => console.error("Wallet WA Error:", e));
                }
            }
        } else {
            order.status = 'Pending';
            if (!order.workStatus || order.workStatus === 'Waiting') {
                order.workStatus = 'Pending';
            }
        }
        await order.save();

        if (order.orderType === 'smm') {
            await tryAutoForwardSmmOrderToProvider(order.orderId).catch((err) => {
                console.warn('Manual approve SMM auto-forward note:', err?.message || err);
            });
        }

        if (order.orderType !== 'wallet_topup') {
            dispatchWhatsAppInvoice(order);
        }

        res.json({ success: true, message: 'Payment approved successfully' });
    } catch (e) {
        console.error("Manual Approve Error:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ Reject Manual Payment
app.post('/api/admin/manual-payments/:orderId/reject', checkAuth, checkAdmin, async (req, res) => {
    try {
        const { reason } = req.body;
        const order = await Order.findOne({ orderId: req.params.orderId });
        if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

        if (!['Pending Verification', 'Balance Verification'].includes(order.paymentStatus)) {
            return res.status(400).json({ success: false, error: 'Order is not pending verification' });
        }

        if (order.paymentStatus === 'Balance Verification') {
            order.paymentStatus = Number(order.paidAmount || 0) > 0 ? 'Partially Paid' : 'Pending';
            order.pendingBalancePayment = null;
            await order.save();
            return res.json({ success: true, message: 'Balance payment proof rejected' });
        }

        order.paymentStatus = 'Failed';
        order.workStatus = 'Cancelled';
        order.status = 'Cancelled';
        order.cancelReason = trimSmmText(reason, 'Payment verification failed. Your payment proof could not be verified — please pay again or contact support with your UTR.');
        await order.save();

        // 📱 WhatsApp Notification to Customer
        if (order.phone && whatsappApi) {
            let cleanNumber = order.phone.toString().replace(/\D/g, '');
            if (cleanNumber.length === 10) cleanNumber = '91' + cleanNumber;
            const clientJid = `${cleanNumber}@s.whatsapp.net`;

            const msg = `❌ *Payment Verification Failed*\n\nHi ${order.customerName || 'User'},\nYour manual payment of ₹${order.finalAmount || order.orderAmount} for Order *${order.orderId}* has been rejected.\n\n*Reason:* ${reason || 'Screenshot verification failed'}\n\nPlease try paying again or contact support for assistance.`;
            whatsappApi.sendTextMessage(clientJid, msg).catch(e => console.error("Reject WA Error:", e));
        }

        res.json({ success: true, message: 'Payment rejected successfully' });
    } catch (e) {
        console.error("Manual Reject Error:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// ✅ SMART PAYMENT CREATION (Isme MAGIC kiya hai)
app.post('/api/create-payment', optionalAuth, async (req, res) => {
    try {
        const orderDetails = req.body?.orderDetails && typeof req.body.orderDetails === 'object' ? req.body.orderDetails : {};
        let { amount, baseAmount, currency, isSmm, serviceId, quantity, orderType, variantIndex, variantId, couponCode, couponModule } = req.body;
        const razorpayKeyId = process.env.RAZORPAY_KEY_ID;

        if (!razorpayKeyId) {
            return res.status(500).json({ success: false, error: 'Payment config missing' });
        }

        let cleanCurrency = currency && currency.length === 3 ? currency : "INR";
        let finalPrice = 0;
        let appliedCouponPricing = null;
        let resolvedDeal = null;
        let resolvedDealState = null;
        const incomingDealToken = String(req.body.dealToken || orderDetails?.dealToken || '').trim().toUpperCase();
        const incomingDealPayMode = String(req.body.dealPayMode || orderDetails?.dealPayMode || 'advance').trim().toLowerCase();
        const incomingDealPayAmount = req.body.dealPayAmount ?? orderDetails?.dealPayAmount ?? null;
        const incomingIsCustomSplit = req.body.isCustomSplit === true || req.body.isCustomSplit === 'true' || orderDetails?.isCustomSplit === true || orderDetails?.isCustomSplit === 'true';
        const incomingSplitTotalAmount = Number(req.body.splitTotalAmount ?? orderDetails?.splitTotalAmount ?? 0);
        const incomingCustomPayAmount = Number(req.body.customPayAmount ?? orderDetails?.customPayAmount ?? 0);
        let resolvedSelfSplit = null;
        const numericAmount = Number(amount);
        const numericBaseAmount = Number(baseAmount);
        const normalizedCouponCode = normalizeCouponCode(couponCode);

        let globalVariant = null;

        // Progressive Detail Collection Extraction
        const customerName = req.body.customerName || req.body.name || (req.body.orderDetails && req.body.orderDetails.customerName) || (req.user && req.user.name) || "Guest";
        const customerEmail = req.body.email || (req.body.orderDetails && req.body.orderDetails.email) || (req.user && req.user.email) || "guest@vibesphere.in";
        const customerPhone = req.body.phone || (req.body.orderDetails && req.body.orderDetails.phone) || (req.user && req.user.mobile) || "9999999999";

        let resolvedUserId = req.user?._id || null;
        if (!resolvedUserId && (customerEmail || customerPhone)) {
            try {
                const orUserSearch = [];
                if (customerEmail && customerEmail !== "guest@vibesphere.in") {
                    orUserSearch.push({ email: customerEmail.toLowerCase().trim() });
                }
                const cleanPhone = String(customerPhone || '').replace(/\D/g, '');
                if (cleanPhone.length >= 10 && !isDummyPhoneNumber(cleanPhone)) {
                    orUserSearch.push({ phone: new RegExp(cleanPhone.slice(-10) + '$') });
                }
                if (orUserSearch.length > 0) {
                    const existingUser = await User.findOne({ $or: orUserSearch }).select('_id').lean();
                    if (existingUser) resolvedUserId = existingUser._id;
                }
            } catch (_err) { }
        }

        if (isSmm || orderType === 'smm') {
            // Secure SMM pricing calculation
            const parsedQuantity = Number(quantity);
            if ((!serviceId && !variantId) || !Number.isFinite(parsedQuantity) || parsedQuantity <= 0) {
                return res.status(400).json({ success: false, error: 'serviceId/variantId and quantity required' });
            }

            const incomingVariantId = Number(variantId || req.body.variantId);
            if (!incomingVariantId) return res.status(400).json({ success: false, error: "Variant ID is missing" });

            const serviceDoc = await SmmService.findOne({ "variants.variantId": incomingVariantId });
            if (!serviceDoc) return res.status(404).json({ success: false, error: "Service not found" });

            const targetVariant = serviceDoc.variants.find(v => v.variantId === incomingVariantId);
            if (!targetVariant) return res.status(404).json({ success: false, error: "Variant data corrupted" });

            let service = serviceDoc;
            let selectedVariant = targetVariant;
            globalVariant = targetVariant;

            const { minQty, maxQty } = getSmmVariantQuantityBounds(selectedVariant);
            if (parsedQuantity < minQty || parsedQuantity > maxQty) {
                return res.status(400).json({ success: false, error: `Quantity must be between ${minQty} and ${maxQty}.` });
            }

            // Calculate price STRICTLY from targetVariant
            let calculatedPrice = (targetVariant.price / 1000) * parsedQuantity;
            if (targetVariant.discountPercent && targetVariant.discountPercent > 0) {
                calculatedPrice = calculatedPrice * (1 - (targetVariant.discountPercent / 100));
            }
            finalPrice = parseFloat(calculatedPrice.toFixed(2));

            if (!Number.isFinite(finalPrice) || finalPrice <= 0) {
                return res.status(400).json({ success: false, error: 'Invalid SMM variant price.' });
            }

            if (normalizedCouponCode) {
                appliedCouponPricing = await resolveCouponCheckoutPricing({
                    code: normalizedCouponCode,
                    cartTotal: finalPrice,
                    moduleName: couponModule || 'smm',
                    user: req.user
                });
                finalPrice = appliedCouponPricing.finalTotal;
            }
            cleanCurrency = "INR";
            console.log(`🔒 SMM Secure Payment calculated: ${finalPrice} INR for service ${service.serviceId}`);
        } else if (orderType === 'wallet_topup') {
            finalPrice = numericAmount;
            if (finalPrice <= 0 || !Number.isFinite(finalPrice)) {
                return res.status(400).json({ success: false, error: 'Invalid topup amount' });
            }
            globalVariant = { name: 'Wallet Top-up' };
        } else if (incomingDealToken) {
            resolvedDeal = await CustomDeal.findOne({ token: incomingDealToken });
            resolvedDealState = resolveDealInstallment(resolvedDeal, {
                payMode: incomingDealPayMode,
                customAmount: incomingDealPayAmount
            });
            finalPrice = resolvedDealState.payable;
            cleanCurrency = resolvedDeal.currency || 'INR';
            globalVariant = { name: resolvedDeal.title };
        } else {
            // Normal agency orders
            let projectTotalAfterCoupon = 0;
            if (normalizedCouponCode) {
                const couponBaseAmount = Number.isFinite(numericBaseAmount) && numericBaseAmount > 0
                    ? numericBaseAmount
                    : (Number.isFinite(incomingSplitTotalAmount) && incomingSplitTotalAmount > 0
                        ? incomingSplitTotalAmount
                        : (Number.isFinite(numericAmount) ? numericAmount : 0));

                if (!Number.isFinite(couponBaseAmount) || couponBaseAmount <= 0) {
                    return res.status(400).json({ success: false, error: 'Original amount is required when applying a coupon.' });
                }

                appliedCouponPricing = await resolveCouponCheckoutPricing({
                    code: normalizedCouponCode,
                    cartTotal: couponBaseAmount,
                    moduleName: couponModule || orderType || 'general',
                    user: req.user
                });
                projectTotalAfterCoupon = appliedCouponPricing.finalTotal;
                finalPrice = projectTotalAfterCoupon;
            } else {
                const rawTotalCandidate = (incomingIsCustomSplit && Number.isFinite(incomingSplitTotalAmount) && incomingSplitTotalAmount > 0)
                    ? incomingSplitTotalAmount
                    : (Number.isFinite(numericBaseAmount) && numericBaseAmount > 0 ? numericBaseAmount : Number(String(amount || 0).replace(/[^\d.]/g, '')));
                if (amount == null && !rawTotalCandidate) {
                    return res.status(400).json({ success: false, error: 'amount required' });
                }
                const cleanAmount = Number(String(amount ?? rawTotalCandidate).replace(/[^\d.]/g, ''));
                if (!Number.isFinite(cleanAmount) || cleanAmount <= 0) {
                    return res.status(400).json({ success: false, error: 'Invalid amount, must be a positive number' });
                }
                projectTotalAfterCoupon = Number.isFinite(rawTotalCandidate) && rawTotalCandidate > 0 ? rawTotalCandidate : cleanAmount;
                finalPrice = cleanAmount;
            }

            if (incomingIsCustomSplit && projectTotalAfterCoupon > 1) {
                const requestedCustom = Number.isFinite(incomingCustomPayAmount) && incomingCustomPayAmount > 0
                    ? incomingCustomPayAmount
                    : finalPrice;
                if (Number.isFinite(requestedCustom) && requestedCustom >= 1 && requestedCustom < projectTotalAfterCoupon) {
                    finalPrice = Number(requestedCustom.toFixed(2));
                    resolvedSelfSplit = {
                        projectTotal: Number(projectTotalAfterCoupon.toFixed(2)),
                        advanceAmount: finalPrice
                    };
                }
            }
        }

        const resolvedOrderItems = Array.isArray(orderDetails?.orderItems) ? orderDetails.orderItems : Array.isArray(req.body.items) ? req.body.items : [];

        if (finalPrice <= 0 && appliedCouponPricing) {
            const freeOrder = await createFreeCheckoutOrder({
                userId: resolvedUserId,
                orderDetails,
                orderType: isSmm || orderType === 'smm' ? 'smm' : 'agency',
                resolvedServiceId: isSmm || orderType === 'smm' ? (serviceId || orderDetails?.serviceId || '') : '',
                resolvedQuantity: isSmm || orderType === 'smm' ? Number(quantity || orderDetails?.quantity || 0) : 0,
                resolvedTargetLink: orderDetails?.targetLink || orderDetails?.instaLink || '',
                selectedVariantName: orderDetails?.selectedVariantName || '',
                selectedVariantId: orderDetails?.selectedVariantId ?? null,
                selectedCountry: orderDetails?.selectedCountry || '',
                selectedQuality: orderDetails?.selectedQuality || '',
                selectedSpeed: orderDetails?.selectedSpeed || '',
                selectedRefill: orderDetails?.selectedRefill || '',
                selectedVariantBasePrice: Number(orderDetails?.selectedVariantBasePrice || 0),
                selectedVariantDiscountPercent: Number(orderDetails?.selectedVariantDiscountPercent || 0),
                selectedVariantDiscountAmount: Number(orderDetails?.selectedVariantDiscountAmount || 0),
                selectedVariantEffectivePrice: Number(orderDetails?.selectedVariantEffectivePrice || 0),
                isDripActive: orderDetails?.isDripFeed === true || orderDetails?.isDripFeed === 'true' || req.body.isDripFeed === true || req.body.isDripFeed === 'true',
                runsVal: Number(orderDetails?.runs || req.body.runs || 1),
                intervalMins: Number(orderDetails?.interval || req.body.interval || 0) * 60,
                qtyPerRun: Number(orderDetails?.quantityPerRun || 0),
                remainingRunsVal: Number(orderDetails?.remainingRuns || 0),
                nextRunTimestamp: orderDetails?.nextRunAt ? new Date(orderDetails.nextRunAt) : null,
                resolvedOrderItems,
                currency: cleanCurrency,
                couponPricing: appliedCouponPricing
            });

            try {
                await incrementCouponUsageByCode(appliedCouponPricing.coupon.code);
            } catch (usageErr) {
                console.error('Failed to increment coupon usage for free checkout:', usageErr);
            }

            return res.json({
                status: 'success_free',
                success: true,
                message: 'Order placed for free!',
                orderId: freeOrder.orderId
            });
        }

        // 🚀 SMART ROUTING DECISION ENGINE
        let providerId = req.body.provider;
        let selectedGateway = null;

        if (!providerId) {
            const activeGateways = await PaymentGateway.find({ isActive: true, gatewayId: { $nin: ['manual-upi', 'manual'] } }).lean();
            selectedGateway = activeGateways.find(g => finalPrice >= g.minOrder && finalPrice <= g.maxOrder);

            if (!selectedGateway) {
                return res.status(400).json({ success: false, message: 'No payment gateway available for this amount.' });
            }
            providerId = selectedGateway.gatewayId.toLowerCase();
        } else {
            // For explicitly requested providers, mock a selectedGateway if needed by subsequent code
            selectedGateway = await PaymentGateway.findOne({ gatewayId: providerId, isActive: true }).lean();
        }

        let upiDiscountAmount = 0;
        if (String(providerId || '').toLowerCase() === 'manual' && orderType !== 'wallet_topup' && finalPrice >= 1) {
            const roundedFinal = Math.max(1, Math.round(finalPrice * (1 - 0.015)));
            if (roundedFinal < finalPrice) {
                upiDiscountAmount = Number((finalPrice - roundedFinal).toFixed(2));
                finalPrice = roundedFinal;
            }
        }

        switch (providerId) {
            case 'razorpay': {
                if (finalPrice > 0 && finalPrice < 1) {
                    return res.status(400).json({ success: false, error: "Razorpay requires a minimum transaction amount of ₹1.00. Please increase your cart value." });
                }

                const envKeyId = process.env.RAZORPAY_KEY_ID;
                const envKeySecret = process.env.RAZORPAY_KEY_SECRET;

                if (!envKeyId || !envKeySecret) {
                    return res.status(500).json({ success: false, error: 'Razorpay environment credentials missing.' });
                }

                const Razorpay = require('razorpay');
                const dynamicRazorpay = new Razorpay({
                    key_id: envKeyId,
                    key_secret: envKeySecret
                });

                const options = {
                    amount: Math.round(finalPrice * 100), // Convert to paise
                    currency: cleanCurrency,
                    receipt: "rcpt_" + Date.now()
                };

                const razorpayOrder = await dynamicRazorpay.orders.create(options);

                return res.json({
                    success: true,
                    provider: 'razorpay',
                    orderData: razorpayOrder,
                    apiKey: envKeyId,
                    internalOrderId: options.receipt,
                    customerName, customerEmail, customerPhone
                });
            }

            case 'phonepe': {
                if (!selectedGateway) {
                    return res.status(500).json({ success: false, error: 'Payment gateway currently unavailable. Please check Admin Panel.' });
                }

                const envClientId = process.env.PHONEPE_CLIENT_ID;
                const envClientVersion = process.env.PHONEPE_CLIENT_VERSION || '1';
                const envClientSecret = process.env.PHONEPE_CLIENT_SECRET;
                const envPhonePeEnv = (process.env.PHONEPE_ENV || 'sandbox').toLowerCase();

                if (!envClientId || !envClientSecret) {
                    return res.status(500).json({ success: false, error: 'PhonePe environment credentials missing.' });
                }

                const clientId = envClientId.trim();
                const clientSecret = envClientSecret.trim();

                let authBaseUrl = 'https://api-preprod.phonepe.com/apis/pg-sandbox';
                let pgBaseUrl = 'https://api-preprod.phonepe.com/apis/pg-sandbox';

                if (envPhonePeEnv === 'production') {
                    authBaseUrl = 'https://api.phonepe.com/apis/identity-manager';
                    pgBaseUrl = 'https://api.phonepe.com/apis/pg';
                }

                const phonepeAmount = Math.round(Number(finalPrice) * 100);
                const merchantTransactionId = "TXN_" + Date.now();

                // PhonePe V2 strictly requires HTTPS URLs for returnUrl and callbackUrl
                const callbackUrl = 'https://www.vibespheremedia.in/api/verify-payment?provider=phonepe';

                let resolvedTargetLink = req.body.targetLink || (orderDetails && orderDetails.targetLink) || (orderDetails && orderDetails.instaLink) || '';
                if (typeof resolvedTargetLink === 'string' && resolvedTargetLink.includes(' (Target Country:')) {
                    resolvedTargetLink = resolvedTargetLink.split(' (Target Country:')[0];
                }

                const generatedOrderId = "#ORD-" + Math.floor(100000 + Math.random() * 900000);
                const pendingOrder = new Order({
                    orderId: generatedOrderId,
                    paymentId: merchantTransactionId,
                    paymentStatus: 'Pending',
                    workStatus: 'Work Pending',
                    status: 'Pending',
                    userId: resolvedUserId,
                    ...(orderDetails && typeof orderDetails === 'object' ? orderDetails : {}),
                    customerName,
                    email: customerEmail.toLowerCase().trim(),
                    phone: customerPhone,
                    package: orderDetails?.package || ((isSmm || orderType === 'smm') ? (globalVariant?.name || 'SMM Service') : 'Service Package'),
                    price: orderDetails?.price || (cleanCurrency === 'USD' ? `$${finalPrice}` : `₹${finalPrice}`),
                    orderAmount: finalPrice,
                    orderItems: Array.isArray(orderDetails?.orderItems) ? orderDetails.orderItems : (Array.isArray(req.body.items) ? req.body.items : []),
                    orderType: (isSmm || orderType === 'smm') ? 'smm' : 'agency',
                    serviceId: (isSmm || orderType === 'smm') ? (serviceId || orderDetails?.serviceId || '') : '',
                    quantity: (isSmm || orderType === 'smm') ? Number(quantity || orderDetails?.quantity || 0) : 0,
                    targetLink: resolvedTargetLink,
                    instaLink: resolvedTargetLink,
                    selectedVariantName: globalVariant && globalVariant.name ? globalVariant.name.trim() : '',
                    selectedVariantId: globalVariant?.variantId ? Number(globalVariant.variantId) : (Number(req.body.variantId || orderDetails?.variantId) || null),
                    selectedCountry: globalVariant && globalVariant.country ? globalVariant.country.trim() : '',
                    selectedQuality: globalVariant && globalVariant.name ? globalVariant.name.trim() : '',
                    selectedSpeed: globalVariant && globalVariant.speed ? globalVariant.speed.trim() : '',
                    selectedRefill: globalVariant && globalVariant.refill ? globalVariant.refill.trim() : '',
                    isDripFeed: orderDetails?.isDripFeed === true || orderDetails?.isDripFeed === 'true',
                    runs: Number(orderDetails?.runs || 1),
                    interval: Number(orderDetails?.interval || 0) * 60,
                    extraInput: req.body.extraInput || orderDetails?.extraInput || '',
                    extraInputType: req.body.extraInputType || orderDetails?.extraInputType || 'none',
                    date: new Date().toLocaleString()
                });

                if (mongoose.connection.readyState === 1) {
                    await pendingOrder.save().catch(e => console.error("PhonePe Pending Order Save Error:", e));
                }

                const axios = require('axios');
                let accessToken = '';

                // Step A: Authorization (OAuth Token)
                try {
                    const tokenParams = new URLSearchParams({
                        client_id: clientId,
                        client_secret: clientSecret,
                        client_version: envClientVersion,
                        grant_type: 'client_credentials'
                    });

                    const tokenResponse = await axios.post(`${authBaseUrl}/v1/oauth/token`, tokenParams.toString(), {
                        headers: {
                            'Content-Type': 'application/x-www-form-urlencoded'
                        }
                    });

                    if (tokenResponse.data && tokenResponse.data.access_token) {
                        accessToken = tokenResponse.data.access_token;
                    } else {
                        console.error("PhonePe Auth Error: No access token received", tokenResponse.data);
                        return res.status(400).json({ success: false, error: 'Failed to authenticate with PhonePe.' });
                    }
                } catch (err) {
                    console.error("PhonePe Auth Request Error:", err.response ? err.response.data : err.message);
                    return res.status(500).json({ success: false, error: 'Failed to retrieve PhonePe authorization token.' });
                }

                // Step B: Create Payment (Checkout V2 API)
                try {
                    const checkoutPayload = {
                        merchantOrderId: merchantTransactionId,
                        amount: phonepeAmount,
                        paymentFlow: {
                            type: "PG_CHECKOUT",
                            merchantUrls: {
                                redirectUrl: callbackUrl + '&transactionId=' + merchantTransactionId,
                                callbackUrl: callbackUrl
                            }
                        }
                    };

                    console.log("----- PHONEPE V2 OUTBOUND PAYLOAD -----");
                    console.log(JSON.stringify(checkoutPayload, null, 2));
                    console.log("----------------------------------------");

                    const checkoutResponse = await axios.post(`${pgBaseUrl}/checkout/v2/pay`, checkoutPayload, {
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `O-Bearer ${accessToken}`,
                            'X-CALLBACK-URL': callbackUrl
                        }
                    });

                    const pgData = checkoutResponse.data;

                    const redirectUrl = pgData.redirectUrl || (pgData.data && pgData.data.redirectUrl) || (pgData.instrumentResponse && pgData.instrumentResponse.redirectInfo && pgData.instrumentResponse.redirectInfo.url);

                    if (!redirectUrl) {
                        console.error("PhonePe No Redirect URL in V2 Response:", pgData);
                        return res.status(400).json({ success: false, error: 'PhonePe did not return a redirect URL.' });
                    }

                    return res.json({
                        success: true,
                        provider: 'phonepe',
                        transactionData: {
                            redirectUrl: redirectUrl,
                            orderId: merchantTransactionId,
                            amount: phonepeAmount
                        },
                        internalOrderId: merchantTransactionId
                    });
                } catch (err) {
                    console.error("PhonePe Checkout V2 Error:", err.response ? err.response.data : err.message);
                    return res.status(500).json({ success: false, error: 'PhonePe checkout initialization failed.' });
                }
            }

            case 'payu': {
                if (!selectedGateway) {
                    return res.status(500).json({ success: false, error: 'Payment gateway currently unavailable. Please check Admin Panel.' });
                }

                const envPayuKey = process.env.PAYU_MERCHANT_KEY;
                const envPayuSalt = process.env.PAYU_SALT;

                if (!envPayuKey || !envPayuSalt) {
                    return res.status(500).json({ success: false, error: 'PayU environment credentials missing.' });
                }

                const payuKey = envPayuKey.trim();
                const payuSalt = envPayuSalt.trim();
                const txnid = "txnid_" + Date.now();
                const payuAmount = String(Number(finalPrice).toFixed(2));
                const productinfo = "VibeSphere Services";
                const firstname = customerName;
                const email = customerEmail;
                const phone = customerPhone;
                const baseUrl = req.headers.origin || (req.protocol + '://' + req.get('host'));
                const surl = `${baseUrl}/api/verify-payment`;
                const furl = `${baseUrl}/api/verify-payment`;

                let resolvedTargetLink = req.body.targetLink || (orderDetails && orderDetails.targetLink) || (orderDetails && orderDetails.instaLink) || '';
                if (typeof resolvedTargetLink === 'string' && resolvedTargetLink.includes(' (Target Country:')) {
                    resolvedTargetLink = resolvedTargetLink.split(' (Target Country:')[0];
                }

                const generatedOrderId = "#ORD-" + Math.floor(100000 + Math.random() * 900000);
                const pendingOrder = new Order({
                    orderId: generatedOrderId,
                    paymentId: txnid,
                    paymentStatus: 'Pending',
                    workStatus: 'Work Pending',
                    status: 'Pending',
                    userId: resolvedUserId,
                    ...(orderDetails && typeof orderDetails === 'object' ? orderDetails : {}),
                    customerName,
                    email: customerEmail ? customerEmail.toLowerCase().trim() : '',
                    phone: customerPhone,
                    package: orderDetails?.package || ((isSmm || orderType === 'smm') ? (globalVariant?.name || 'SMM Service') : 'Service Package'),
                    price: orderDetails?.price || (cleanCurrency === 'USD' ? `$${finalPrice}` : `₹${finalPrice}`),
                    orderAmount: finalPrice,
                    orderItems: Array.isArray(orderDetails?.orderItems) ? orderDetails.orderItems : (Array.isArray(req.body.items) ? req.body.items : []),
                    orderType: (isSmm || orderType === 'smm') ? 'smm' : 'agency',
                    serviceId: (isSmm || orderType === 'smm') ? (serviceId || orderDetails?.serviceId || '') : '',
                    quantity: (isSmm || orderType === 'smm') ? Number(quantity || orderDetails?.quantity || 0) : 0,
                    targetLink: resolvedTargetLink,
                    instaLink: resolvedTargetLink,
                    selectedVariantName: globalVariant && globalVariant.name ? globalVariant.name.trim() : '',
                    selectedVariantId: globalVariant?.variantId ? Number(globalVariant.variantId) : (Number(req.body.variantId || orderDetails?.variantId) || null),
                    selectedCountry: globalVariant && globalVariant.country ? globalVariant.country.trim() : '',
                    selectedQuality: globalVariant && globalVariant.name ? globalVariant.name.trim() : '',
                    selectedSpeed: globalVariant && globalVariant.speed ? globalVariant.speed.trim() : '',
                    selectedRefill: globalVariant && globalVariant.refill ? globalVariant.refill.trim() : '',
                    isDripFeed: orderDetails?.isDripFeed === true || orderDetails?.isDripFeed === 'true',
                    runs: Number(orderDetails?.runs || 1),
                    interval: Number(orderDetails?.interval || 0) * 60,
                    extraInput: req.body.extraInput || orderDetails?.extraInput || '',
                    extraInputType: req.body.extraInputType || orderDetails?.extraInputType || 'none',
                    date: new Date().toLocaleString()
                });

                if (mongoose.connection.readyState === 1) {
                    await pendingOrder.save().catch(e => console.error("PayU Pending Order Save Error:", e));
                }

                // PayU Hash Formula: key|txnid|amount|productinfo|firstname|email|||||||||||salt
                const hashString = `${payuKey}|${txnid}|${payuAmount}|${productinfo}|${firstname}|${email}|||||||||||${payuSalt}`;
                const hash = crypto.createHash('sha512').update(hashString).digest('hex');

                return res.json({
                    success: true,
                    provider: 'payu',
                    transactionData: {
                        key: payuKey,
                        txnid: txnid,
                        amount: payuAmount,
                        productinfo: productinfo,
                        firstname: firstname,
                        email: email,
                        surl: surl,
                        furl: furl,
                        hash: hash
                    },
                    apiKey: payuKey,
                    internalOrderId: txnid
                });
            }

            case 'manual': {
                if (resolvedDeal && resolvedDeal.linkedOrderId && Number(resolvedDeal.paidAmount || 0) > 0) {
                    return res.json({
                        success: true,
                        provider: 'manual',
                        internalOrderId: resolvedDeal.linkedOrderId,
                        isBalancePayment: true,
                        amount: finalPrice,
                        upiDiscountAmount,
                        dealToken: resolvedDeal.token,
                        message: 'Pending balance manual verification'
                    });
                }

                const generatedOrderId = "#ORD-" + Math.floor(100000 + Math.random() * 900000);
                const merchantTransactionId = "MANUAL_" + Date.now();

                let manualSplitDeal = resolvedDeal;
                if (!manualSplitDeal && resolvedSelfSplit) {
                    manualSplitDeal = await createUniqueCustomDeal({
                        title: orderDetails?.package || 'Custom Split Order',
                        clientName: customerName,
                        clientEmail: customerEmail,
                        clientPhone: customerPhone,
                        notes: 'Client Checkout Custom Split (Manual UPI)',
                        totalAmount: resolvedSelfSplit.projectTotal,
                        advanceAmount: resolvedSelfSplit.advanceAmount,
                        currency: cleanCurrency,
                        linkedOrderId: generatedOrderId,
                        createdBy: 'Client Self-Split'
                    });
                }

                let resolvedTargetLink = req.body.targetLink || (orderDetails && orderDetails.targetLink) || (orderDetails && orderDetails.instaLink) || '';
                if (typeof resolvedTargetLink === 'string' && resolvedTargetLink.includes(' (Target Country:')) {
                    resolvedTargetLink = resolvedTargetLink.split(' (Target Country:')[0];
                }

                const pendingOrder = new Order({
                    orderId: generatedOrderId,
                    paymentId: merchantTransactionId, // Will be replaced by UTR later
                    paymentStatus: 'Pending',
                    workStatus: 'Work Pending',
                    status: 'Pending',
                    userId: resolvedUserId,
                    ...(orderDetails && typeof orderDetails === 'object' ? orderDetails : {}),
                    customerName,
                    email: customerEmail ? customerEmail.toLowerCase().trim() : '',
                    phone: customerPhone,
                    package: manualSplitDeal ? manualSplitDeal.title : (orderDetails?.package || ((isSmm || orderType === 'smm') ? (globalVariant?.name || 'SMM Service') : 'Service Package')),
                    price: cleanCurrency === 'USD' ? `$${finalPrice}` : `₹${finalPrice}`,
                    orderAmount: finalPrice,
                    finalAmount: finalPrice,
                    upiDiscountAmount,
                    dealToken: manualSplitDeal ? manualSplitDeal.token : '',
                    totalProjectAmount: manualSplitDeal ? manualSplitDeal.totalAmount : 0,
                    paidAmount: 0,
                    remainingAmount: manualSplitDeal ? manualSplitDeal.totalAmount : 0,
                    paymentStage: resolvedDealState ? resolvedDealState.stage : (resolvedSelfSplit ? 'advance' : 'full'),
                    orderItems: Array.isArray(orderDetails?.orderItems) ? orderDetails.orderItems : (Array.isArray(req.body.items) ? req.body.items : []),
                    orderType: (orderType === 'wallet_topup') ? 'wallet_topup' : ((isSmm || orderType === 'smm') ? 'smm' : 'agency'),
                    serviceId: (isSmm || orderType === 'smm') ? (serviceId || orderDetails?.serviceId || '') : '',
                    quantity: (isSmm || orderType === 'smm') ? Number(quantity || orderDetails?.quantity || 0) : 0,
                    targetLink: resolvedTargetLink,
                    instaLink: resolvedTargetLink,
                    selectedVariantName: globalVariant && globalVariant.name ? globalVariant.name.trim() : '',
                    selectedVariantId: globalVariant?.variantId ? Number(globalVariant.variantId) : (Number(req.body.variantId || orderDetails?.variantId) || null),
                    selectedCountry: globalVariant && globalVariant.country ? globalVariant.country.trim() : '',
                    selectedQuality: globalVariant && globalVariant.name ? globalVariant.name.trim() : '',
                    selectedSpeed: globalVariant && globalVariant.speed ? globalVariant.speed.trim() : '',
                    selectedRefill: globalVariant && globalVariant.refill ? globalVariant.refill.trim() : '',
                    isDripFeed: orderDetails?.isDripFeed === true || orderDetails?.isDripFeed === 'true',
                    runs: Number(orderDetails?.runs || 1),
                    interval: Number(orderDetails?.interval || 0) * 60,
                    extraInput: req.body.extraInput || orderDetails?.extraInput || '',
                    extraInputType: req.body.extraInputType || orderDetails?.extraInputType || 'none',
                    date: new Date().toLocaleString()
                });

                if (mongoose.connection.readyState === 1) {
                    await pendingOrder.save().catch(e => console.error("Manual Pending Order Save Error:", e));
                }

                return res.json({
                    success: true,
                    provider: 'manual',
                    internalOrderId: generatedOrderId,
                    amount: finalPrice,
                    upiDiscountAmount,
                    message: 'Pending manual verification'
                });
            }

            default: {
                return res.status(400).json({ success: false, message: 'Unsupported payment provider selected.' });
            }
        }
    } catch (error) {
        console.error("❌ Payment Error:", error);
        res.status(error.status || 500).json({ success: false, error: error.message || 'Payment Error' });
    }
});

// --- WHATSAPP DISPATCH LOGIC ---
async function getInvoiceBuffer(order) {
    return new Promise((resolve, reject) => {
        try {
            const doc = new PDFDocument({ margin: 40, size: 'A4' });
            const buffers = [];

            doc.on('data', buffers.push.bind(buffers));
            doc.on('end', () => resolve(Buffer.concat(buffers)));
            doc.on('error', (err) => reject(err)); // Stream error boundary

            // The master orchestrator internally calls doc.end()
            buildProfessionalInvoice(doc, order);
        } catch (error) {
            reject(error);
        }
    });
}

async function dispatchWhatsAppInvoice(existingOrder) {
    try {
        console.log("🚀 WhatsApp Dispatch Triggered for Order:", existingOrder.orderId);
        if (existingOrder?.orderType === 'smm' && /^paid/i.test(String(existingOrder.paymentStatus || '')) && !existingOrder.providerOrderId) {
            tryAutoForwardSmmOrderToProvider(existingOrder).catch(() => { });
        }

        if (false) { // waSocket check removed for OpenWA migration
            console.log("⚠️ WhatsApp Socket not active. Skipping invoice dispatch.");
            return;
        }

        console.log("📦 Generating PDF Buffer...");
        const pdfBuffer = await getInvoiceBuffer(existingOrder);
        console.log("✅ PDF Buffer Generated successfully. Size:", pdfBuffer.length);

        const cleanPhone = (num) => {
            if (!num) return null;
            // 1. Strip all non-numeric characters
            let cleaned = num.toString().replace(/\D/g, '');
            // 2. Remove leading 0 if present
            if (cleaned.startsWith('0')) {
                cleaned = cleaned.substring(1);
            }
            // 3. Automatically prefix with 91 if it's exactly 10 digits long
            if (cleaned.length === 10) {
                cleaned = '91' + cleaned;
            }
            return cleaned;
        };

        const customerNumber = cleanPhone(existingOrder.phone);
        const clientJid = customerNumber ? `${customerNumber}@s.whatsapp.net` : null;
        const groupJid = process.env.WHATSAPP_GROUP_JID;

        console.log("📱 Sending to Client JID:", clientJid, "and Group JID:", groupJid);

        if (clientJid) {
            try {
                const customerMsg = `Hello ${existingOrder.customerName || 'Valued Customer'}, your order ${existingOrder.orderId} of ${existingOrder.orderAmount} INR has been successfully placed! Thanks for choosing VibeSphere Media.`;
                const filename = `Invoice-${existingOrder.orderId}.pdf`;

                await whatsappApi.sendDocumentMessage(clientJid, pdfBuffer, filename, customerMsg);
                console.log(`✅ PDF Invoice dispatched to Customer: ${customerNumber}`);
            } catch (clientErr) {
                console.error(`❌ Client WhatsApp Dispatch Error:`, clientErr.message);
            }
        }

        if (groupJid) {
            try {
                const adminMsg = `🔥 New Order Received! Order ID: ${existingOrder.orderId}, Customer: ${existingOrder.customerName}, Amount: ${existingOrder.orderAmount} INR.`;
                const filename = `Invoice-${existingOrder.orderId}.pdf`;

                await whatsappApi.sendDocumentMessage(groupJid, pdfBuffer, filename, adminMsg);
                console.log(`✅ PDF Order Alert dispatched to Admin Group: ${groupJid}`);
            } catch (adminErr) {
                console.error(`❌ Admin Group WhatsApp Dispatch Error:`, adminErr.message);
            }
        } else {
            console.log("⚠️ WHATSAPP_GROUP_JID not configured in .env, skipping admin group alert.");
        }

        if (existingOrder.email) {
            try {
                let mailOptions = {
                    from: process.env.EMAIL_USER,
                    to: existingOrder.email,
                    subject: `Order Confirmed! Your Invoice ${existingOrder.orderId} - VibeSphere Media`,
                    text: `Hi ${existingOrder.customerName || 'Valued Customer'},\n\nThank you for choosing VibeSphere Media! Your payment was successful and your order (${existingOrder.orderId}) is now confirmed.\n\nPlease find your official invoice attached to this email.\n\nOur team will contact you shortly to start the work.\n\nRegards,\nTeam VibeSphere`,
                    attachments: [{ filename: `Invoice-${existingOrder.orderId}.pdf`, content: pdfBuffer }]
                };
                transporter.sendMail(mailOptions).catch(err => console.error('Background Email Promise Error:', err));
                console.log(`✅ Email Invoice dispatched to Customer: ${existingOrder.email}`);
            } catch (emailErr) {
                console.error(`❌ Client Email Dispatch Error:`, emailErr.message);
            }
        }

    } catch (err) {
        console.error("❌ WhatsApp Dispatch Error:", err);
    }
}

app.all('/api/verify-payment', optionalAuth, async (req, res) => {
    let { provider, internalOrderId, razorpay_order_id, razorpay_payment_id, razorpay_signature, orderDetails, isSmm, serviceId, quantity, targetLink, orderType: incomingOrderType } = req.body;

    let activeProvider = req.body.provider || req.query.provider;
    if (!activeProvider && req.body.mihpayid && req.body.txnid) {
        activeProvider = 'payu';
    }
    if (!activeProvider && (req.body.transactionId || (req.body.response && typeof req.body.response === 'string'))) {
        activeProvider = 'phonepe';
    }
    activeProvider = (activeProvider || 'razorpay').toLowerCase();

    if (activeProvider === 'payu' && !internalOrderId) {
        internalOrderId = req.body.txnid;
    }
    if (activeProvider === 'phonepe' && !internalOrderId) {
        internalOrderId = req.body.transactionId;
    }

    console.log("--- VERIFY PAYMENT DEBUG ---");
    console.log("Provider detected:", activeProvider);
    console.log("Request Body:", req.body);
    console.log("----------------------------");

    let isSignatureValid = false;

    switch (activeProvider) {
        case 'razorpay': {
            const razorpayConfig = await PaymentGateway.findOne({ gatewayId: 'razorpay', isActive: true });
            if (!razorpayConfig) {
                return res.status(400).json({ success: false, error: 'Razorpay gateway is disabled or not found.' });
            }

            const envKeySecret = process.env.RAZORPAY_KEY_SECRET;
            if (!envKeySecret) {
                return res.status(500).json({ success: false, error: 'Razorpay environment secret missing.' });
            }

            const body = razorpay_order_id + "|" + razorpay_payment_id;
            const expectedSignature = crypto.createHmac('sha256', envKeySecret)
                .update(body.toString()).digest('hex');

            if (expectedSignature === razorpay_signature) {
                isSignatureValid = true;
            }
            break;
        }

        case 'phonepe': {
            const phonepeConfig = await PaymentGateway.findOne({ gatewayId: 'phonepe', isActive: true });
            if (!phonepeConfig) {
                return res.redirect('/checkout?status=failed&reason=phonepe_gateway_disabled');
            }

            const envClientId = process.env.PHONEPE_CLIENT_ID;
            const envClientSecret = process.env.PHONEPE_CLIENT_SECRET;
            const envPhonePeEnv = (process.env.PHONEPE_ENV || 'sandbox').toLowerCase();

            if (!envClientId || !envClientSecret) {
                return res.redirect('/checkout?status=failed&reason=phonepe_credentials_missing');
            }

            const clientId = envClientId.trim();
            const clientSecret = envClientSecret.trim();

            let authBaseUrl = 'https://api-preprod.phonepe.com/apis/pg-sandbox';
            let pgBaseUrl = 'https://api-preprod.phonepe.com/apis/pg-sandbox';

            if (envPhonePeEnv === 'production') {
                authBaseUrl = 'https://api.phonepe.com/apis/identity-manager';
                pgBaseUrl = 'https://api.phonepe.com/apis/pg';
            }

            let merchantOrderId = req.query.merchantOrderId || req.body.merchantOrderId || req.body.transactionId || req.query.transactionId || internalOrderId;

            if (!merchantOrderId && req.body.response) {
                try {
                    const decodedStr = Buffer.from(req.body.response, 'base64').toString('utf8');
                    const decodedJson = JSON.parse(decodedStr);
                    merchantOrderId = decodedJson.data?.merchantTransactionId || merchantOrderId;
                    req.isPhonePeWebhook = true;
                } catch (e) {
                    console.error("Failed to decode PhonePe webhook response", e);
                }
            }

            if (!merchantOrderId) {
                if (req.isPhonePeWebhook) return res.status(400).send('Missing Order ID');
                return res.redirect('/checkout?status=failed&reason=phonepe_missing_order_id');
            }

            const axios = require('axios');
            let accessToken = '';

            try {
                const envClientVersion = process.env.PHONEPE_CLIENT_VERSION || '1';
                const tokenParams = new URLSearchParams({
                    client_id: clientId,
                    client_secret: clientSecret,
                    client_version: envClientVersion,
                    grant_type: 'client_credentials'
                });

                const tokenResponse = await axios.post(`${authBaseUrl}/v1/oauth/token`, tokenParams.toString(), {
                    headers: {
                        'Content-Type': 'application/x-www-form-urlencoded'
                    }
                });

                if (tokenResponse.data && tokenResponse.data.access_token) {
                    accessToken = tokenResponse.data.access_token;
                } else {
                    return res.redirect('/checkout?status=failed&reason=phonepe_auth_failed');
                }
            } catch (err) {
                console.error("PhonePe Auth Request Error in Verify:", err.response ? err.response.data : err.message);
                return res.redirect('/checkout?status=failed&reason=phonepe_auth_failed');
            }

            try {
                let pgData = null;
                let state = null;
                let attempts = 0;
                const maxAttempts = req.isPhonePeWebhook ? 1 : 4; // Wait up to 9 seconds if browser GET

                while (attempts < maxAttempts) {
                    const statusResponse = await axios.get(`${pgBaseUrl}/checkout/v2/order/${merchantOrderId}/status`, {
                        headers: {
                            'Authorization': `O-Bearer ${accessToken}`
                        }
                    });

                    pgData = statusResponse.data;
                    state = pgData.state || pgData.status || (pgData.data && pgData.data.state);

                    if (state === 'PENDING' && attempts < maxAttempts - 1) {
                        attempts++;
                        await new Promise(resolve => setTimeout(resolve, 3000));
                    } else {
                        break;
                    }
                }

                if (state === 'COMPLETED' || state === 'SUCCESS' || state === 'PAYMENT_SUCCESS') {
                    const existingOrder = await Order.findOne({ paymentId: merchantOrderId });

                    if (existingOrder) {
                        if (existingOrder.status !== 'Paid') {
                            existingOrder.status = 'Paid';
                            existingOrder.paymentStatus = 'Paid';
                            let phonepeTxnId = merchantOrderId;
                            if (pgData.paymentDetails && pgData.paymentDetails.length > 0) {
                                phonepeTxnId = pgData.paymentDetails[0].transactionId || merchantOrderId;
                            } else if (pgData.data && pgData.data.transactionId) {
                                phonepeTxnId = pgData.data.transactionId;
                            } else if (pgData.providerReferenceId) {
                                phonepeTxnId = pgData.providerReferenceId;
                            }
                            existingOrder.paymentId = phonepeTxnId;
                            await existingOrder.save();
                            dispatchWhatsAppInvoice(existingOrder); // Fire-and-forget notification hook (WhatsApp & Email)
                        }

                        if (existingOrder.orderType === 'wallet_topup') {
                            const user = await User.findById(existingOrder.userId);
                            if (user && user.walletStatus !== 'Frozen' && user.walletStatus !== 'Hold') {
                                user.walletBalance = (user.walletBalance || 0) + (existingOrder.finalAmount || existingOrder.orderAmount);
                                await user.save();
                                const transaction = new Transaction({
                                    userId: user._id, type: 'Credit', amount: (existingOrder.finalAmount || existingOrder.orderAmount), description: 'Wallet Top-up via PhonePe', transactionId: existingOrder.paymentId, status: 'Success'
                                });
                                await transaction.save();
                            }
                            if (req.isPhonePeWebhook) return res.status(200).send('OK');
                            return res.redirect('/dashboard?tab=wallet&topup_success=true');
                        }

                        if (req.isPhonePeWebhook) return res.status(200).send('OK');
                        return res.redirect(`/checkout?step=3&status=success&orderId=${encodeURIComponent(existingOrder.orderId)}&paymentId=${encodeURIComponent(existingOrder.paymentId || '')}&amount=${encodeURIComponent(existingOrder.finalAmount || existingOrder.price || '')}&method=phonepe`);
                    } else {
                        if (req.isPhonePeWebhook) return res.status(404).send('Order not found');
                        return res.redirect('/checkout?status=failed&reason=phonepe_order_not_found');
                    }
                } else {
                    if (req.isPhonePeWebhook) return res.status(200).send('OK');
                    return res.redirect('/checkout?status=failed&reason=phonepe_v2_failed');
                }

            } catch (err) {
                console.error("PhonePe Status Verification Error:", err.response ? err.response.data : err.message);
                if (req.isPhonePeWebhook) return res.status(500).send('Verification Error');
                return res.redirect('/checkout?status=failed&reason=phonepe_v2_failed');
            }
        }

        case 'payu': {
            const payuConfig = await PaymentGateway.findOne({ gatewayId: 'payu', isActive: true });
            if (!payuConfig) {
                return res.redirect('/checkout?status=failed&reason=payu_gateway_disabled');
            }

            const envPayuSalt = process.env.PAYU_SALT;
            if (!envPayuSalt) {
                return res.redirect('/checkout?status=failed&reason=payu_salt_missing');
            }
            const decryptedSalt = envPayuSalt.trim();

            const { status, txnid, amount, productinfo, firstname, email, hash, key } = req.body;

            // Reverse Hash Formula: salt|status|||||||||||email|firstname|productinfo|amount|txnid|key
            const reverseHashString = `${decryptedSalt}|${status}|||||||||||${email}|${firstname}|${productinfo}|${amount}|${txnid}|${key}`;
            const generatedHash = crypto.createHash('sha512').update(reverseHashString).digest('hex');

            console.log("PayU Received Hash:", hash);
            console.log("PayU Generated Reverse Hash:", generatedHash);

            if (generatedHash === hash && status === 'success') {
                const existingOrder = await Order.findOne({ paymentId: txnid });
                if (existingOrder) {
                    existingOrder.status = 'Paid';
                    existingOrder.paymentStatus = 'Paid';
                    existingOrder.paymentId = req.body.mihpayid;
                    await existingOrder.save();

                    dispatchWhatsAppInvoice(existingOrder); // Fire-and-forget notification hook

                    if (existingOrder.orderType === 'wallet_topup') {
                        const user = await User.findById(existingOrder.userId);
                        if (user && user.walletStatus !== 'Frozen' && user.walletStatus !== 'Hold') {
                            user.walletBalance = (user.walletBalance || 0) + (existingOrder.finalAmount || existingOrder.orderAmount);
                            await user.save();
                            const transaction = new Transaction({
                                userId: user._id, type: 'Credit', amount: (existingOrder.finalAmount || existingOrder.orderAmount), description: 'Wallet Top-up via PayU', transactionId: existingOrder.paymentId, status: 'Success'
                            });
                            await transaction.save();
                        }
                        return res.redirect('/dashboard?tab=wallet&topup_success=true');
                    }

                    return res.redirect(`/checkout?step=3&status=success&orderId=${encodeURIComponent(existingOrder.orderId)}&paymentId=${encodeURIComponent(existingOrder.paymentId || '')}&amount=${encodeURIComponent(existingOrder.finalAmount || existingOrder.price || '')}&method=payu`);
                } else {
                    return res.redirect('/checkout?status=failed&reason=payu_order_not_found');
                }
            } else {
                return res.redirect('/checkout?status=failed&reason=payu_invalid_signature');
            }
        }

        default: {
            return res.status(400).json({ success: false, error: 'Unknown payment provider.' });
        }
    }

    if (isSignatureValid) {
        let normalizedOrderAmount = 0;
        let orderType = 'agency';
        let resolvedServiceId = '';
        let resolvedQuantity = 0;
        let resolvedTargetLink = '';
        let selectedVariantName = '';
        let selectedVariantId = null;
        let selectedCountry = '';
        let selectedQuality = '';
        let selectedSpeed = '';
        let selectedRefill = '';
        let selectedVariantBasePrice = 0;
        let selectedVariantDiscountPercent = 0;
        let selectedVariantDiscountAmount = 0;
        let selectedVariantEffectivePrice = 0;

        if (isSmm || orderDetails?.isSmm || incomingOrderType === 'smm' || orderDetails?.orderType === 'smm') {
            orderType = 'smm';
            const requestedServiceId = serviceId || orderDetails?.serviceId || '';
            resolvedServiceId = requestedServiceId;
            resolvedQuantity = Number(quantity || orderDetails?.quantity || 0);
            resolvedTargetLink = targetLink || orderDetails?.targetLink || orderDetails?.instaLink || '';
            if (typeof resolvedTargetLink === 'string' && resolvedTargetLink.includes(' (Target Country:')) {
                resolvedTargetLink = resolvedTargetLink.split(' (Target Country:')[0];
            }
            const variantIdx = orderDetails?.variantIndex != null ? orderDetails.variantIndex : (req.body.variantIndex || 0);
            const requestedVariantId = orderDetails?.variantId != null ? orderDetails.variantId : req.body.variantId;

            // Secure recalculation on server side
            try {
                const incomingVariantId = Number(requestedVariantId);
                if (!incomingVariantId) throw new Error("Variant ID is missing");

                const serviceDoc = await SmmService.findOne({ "variants.variantId": incomingVariantId });
                if (!serviceDoc) throw new Error("Service not found");

                const targetVariant = serviceDoc.variants.find(v => v.variantId === incomingVariantId);
                if (!targetVariant) throw new Error("Variant data corrupted");

                resolvedServiceId = serviceDoc.serviceId;
                selectedVariantName = trimSmmText(targetVariant.name);
                selectedVariantId = normalizeSmmServiceIdValue(targetVariant.variantId);
                selectedCountry = trimSmmText(targetVariant.country);
                selectedQuality = selectedVariantName;
                selectedSpeed = trimSmmText(targetVariant.speed);
                selectedRefill = trimSmmText(targetVariant.refill);

                const pricing = getSmmVariantPricing(targetVariant);
                selectedVariantBasePrice = pricing.basePrice;
                selectedVariantDiscountPercent = pricing.discountPercent;
                selectedVariantDiscountAmount = pricing.discountAmount;
                selectedVariantEffectivePrice = pricing.effectivePrice;

                let calculatedPrice = (targetVariant.price / 1000) * resolvedQuantity;
                if (targetVariant.discountPercent && targetVariant.discountPercent > 0) {
                    calculatedPrice = calculatedPrice * (1 - (targetVariant.discountPercent / 100));
                }
                normalizedOrderAmount = parseFloat(calculatedPrice.toFixed(2));
            } catch (err) {
                console.error("Server side recalculation error:", err);
            }
        }
        const verifyIsSelfSplit = (req.body.isCustomSplit === true || req.body.isCustomSplit === 'true' || orderDetails?.isCustomSplit === true || orderDetails?.isCustomSplit === 'true')
            && orderType === 'agency';
        if (orderType !== 'smm') {
            const amountCandidate = verifyIsSelfSplit
                ? (orderDetails?.baseAmount ?? req.body.baseAmount ?? orderDetails?.splitTotalAmount ?? req.body.splitTotalAmount ?? orderDetails?.price ?? orderDetails?.amount ?? 0)
                : (orderDetails?.price ?? orderDetails?.amount ?? 0);
            if (typeof amountCandidate === 'number') {
                normalizedOrderAmount = Number.isFinite(amountCandidate) ? amountCandidate : 0;
            } else if (typeof amountCandidate === 'string') {
                const cleanedAmount = amountCandidate.replace(/,/g, '').replace(/[^\d.-]/g, '');
                const parsedAmount = Number(cleanedAmount);
                normalizedOrderAmount = Number.isFinite(parsedAmount) ? parsedAmount : 0;
            }
        }

        const normalizedCouponCode = normalizeCouponCode(orderDetails?.couponCode || req.body.couponCode);
        const normalizedCouponFinalTotal = normalizeCheckoutTotal(orderDetails?.couponFinalTotal ?? req.body.couponFinalTotal);
        if (normalizedCouponCode) {
            if (req.user) {
                try {
                    const couponPricing = await resolveCouponCheckoutPricing({
                        code: normalizedCouponCode,
                        cartTotal: normalizedOrderAmount,
                        moduleName: orderDetails?.couponModule || (orderType === 'smm' ? 'smm' : 'general'),
                        user: req.user
                    });
                    normalizedOrderAmount = couponPricing.finalTotal;
                    if (orderDetails && typeof orderDetails === 'object') {
                        orderDetails.couponCode = couponPricing.coupon.code;
                        orderDetails.couponDiscountAmount = couponPricing.discountAmount;
                        orderDetails.couponFinalTotal = couponPricing.finalTotal;
                        orderDetails.couponModule = couponPricing.module;
                    }
                } catch (couponError) {
                    console.error('Coupon verification failed:', couponError);
                    if (normalizedCouponFinalTotal !== null) {
                        normalizedOrderAmount = normalizedCouponFinalTotal;
                    }
                }
            } else if (normalizedCouponFinalTotal !== null) {
                normalizedOrderAmount = normalizedCouponFinalTotal;
            }
        }

        let resolvedUserId = req.user?._id || null;
        const resolvedOrderItems = Array.isArray(orderDetails?.orderItems) ? orderDetails.orderItems : [];

        // If no active session is available, try to map to an existing user by checkout email or phone.
        if (!resolvedUserId && (orderDetails?.email || orderDetails?.phone || req.body.email || req.body.phone)) {
            try {
                const checkoutEmail = orderDetails?.email || req.body.email;
                const checkoutPhone = orderDetails?.phone || req.body.phone;
                const orUserSearch = [];
                if (checkoutEmail && checkoutEmail !== "guest@vibesphere.in") {
                    orUserSearch.push({ email: String(checkoutEmail).toLowerCase().trim() });
                }
                const cleanPhone = String(checkoutPhone || '').replace(/\D/g, '');
                if (cleanPhone.length >= 10 && !isDummyPhoneNumber(cleanPhone)) {
                    orUserSearch.push({ phone: new RegExp(cleanPhone.slice(-10) + '$') });
                }
                if (orUserSearch.length > 0) {
                    const existingUser = await User.findOne({ $or: orUserSearch }).select('_id').lean();
                    resolvedUserId = existingUser?._id || null;
                }
            } catch (_err) {
                resolvedUserId = null;
            }
        }

        const incomingIsDripFeed = req.body.isDripFeed === true || req.body.isDripFeed === 'true' || orderDetails?.isDripFeed === true || orderDetails?.isDripFeed === 'true';
        const incomingRuns = Number(req.body.runs || orderDetails?.runs || 1);
        const incomingInterval = Number(req.body.interval || orderDetails?.interval || 0);

        const isDripActive = (orderType === 'smm') && incomingIsDripFeed;
        const runsVal = isDripActive ? Math.max(2, incomingRuns) : 1;
        const intervalMins = isDripActive ? (incomingInterval * 60) : 0;
        const qtyPerRun = isDripActive ? Math.floor(resolvedQuantity / runsVal) : resolvedQuantity;
        const remainingRunsVal = isDripActive ? runsVal : 0;
        const nextRunTimestamp = isDripActive ? new Date() : null;

        const incomingDealToken = String(req.body.dealToken || orderDetails?.dealToken || '').trim().toUpperCase();
        const incomingDealPayMode = String(req.body.dealPayMode || orderDetails?.dealPayMode || 'advance').trim().toLowerCase();
        const incomingDealPayAmount = req.body.dealPayAmount ?? orderDetails?.dealPayAmount ?? null;
        let verifiedDealDoc = null;
        let verifiedDealState = null;

        if (incomingDealToken && orderType === 'agency') {
            verifiedDealDoc = await CustomDeal.findOne({ token: incomingDealToken });
            if (verifiedDealDoc) {
                verifiedDealState = resolveDealInstallment(verifiedDealDoc, {
                    payMode: incomingDealPayMode,
                    customAmount: incomingDealPayAmount
                });
                normalizedOrderAmount = verifiedDealState.payable;
            }
        } else if (verifyIsSelfSplit && normalizedOrderAmount > 1) {
            const verifyProjectTotal = Number(normalizedOrderAmount.toFixed(2));
            const verifyCustomPay = Number(req.body.customPayAmount ?? orderDetails?.customPayAmount ?? 0);
            if (Number.isFinite(verifyCustomPay) && verifyCustomPay >= 1 && verifyCustomPay < verifyProjectTotal) {
                const cleanCustomPay = Number(verifyCustomPay.toFixed(2));
                verifiedDealDoc = await createUniqueCustomDeal({
                    title: orderDetails?.package || 'Custom Split Order',
                    clientName: (orderDetails && (orderDetails.customerName || orderDetails.name)) || req.body.name || 'Guest User',
                    clientEmail: orderDetails?.email || req.body.email || '',
                    clientPhone: orderDetails?.phone || req.body.phone || '',
                    notes: 'Client Checkout Custom Split',
                    totalAmount: verifyProjectTotal,
                    advanceAmount: cleanCustomPay,
                    currency: req.body.currency || orderDetails?.currency || 'INR',
                    createdBy: 'Client Self-Split'
                });
                verifiedDealState = {
                    payable: cleanCustomPay,
                    stage: 'advance',
                    label: 'Advance Booking Payment'
                };
                normalizedOrderAmount = cleanCustomPay;
            }
        }

        let newOrder = null;
        if (verifiedDealDoc && verifiedDealState) {
            const settlement = await applyDealInstallmentSettlement({
                deal: verifiedDealDoc,
                installmentAmount: normalizedOrderAmount,
                paymentMethod: activeProvider === 'razorpay' ? 'Razorpay' : activeProvider.toUpperCase(),
                paymentId: razorpay_payment_id,
                label: verifiedDealState.label,
                stage: verifiedDealState.stage,
                orderPayload: {
                    orderId: "#ORD-" + Math.floor(100000 + Math.random() * 900000),
                    workStatus: 'Work Pending',
                    status: 'Work Pending',
                    userId: resolvedUserId,
                    ...(orderDetails && typeof orderDetails === 'object' ? orderDetails : {}),
                    customerName: (orderDetails && (orderDetails.customerName || orderDetails.name)) || req.body.name || verifiedDealDoc.clientName || 'Guest User',
                    email: (orderDetails?.email || req.body.email || verifiedDealDoc.clientEmail || '').toLowerCase().trim(),
                    phone: orderDetails?.phone || req.body.phone || verifiedDealDoc.clientPhone || '',
                    package: verifiedDealDoc.title,
                    orderItems: resolvedOrderItems,
                    orderType: 'agency',
                    targetLink: resolvedTargetLink,
                    instaLink: resolvedTargetLink || orderDetails?.instaLink || '',
                    date: new Date().toLocaleString()
                }
            });
            newOrder = settlement?.order;
        } else {
            newOrder = new Order({
                orderId: "#ORD-" + Math.floor(100000 + Math.random() * 900000),
                paymentId: razorpay_payment_id,
                paymentStatus: 'Paid',
                workStatus: 'Work Pending',
                status: 'Work Pending',
                userId: resolvedUserId,
                ...(orderDetails && typeof orderDetails === 'object' ? orderDetails : {}),
                customerName: (orderDetails && (orderDetails.customerName || orderDetails.name)) || req.body.name || 'Guest User',
                email: (orderDetails?.email || req.body.email || '').toLowerCase().trim(),
                phone: orderDetails?.phone || req.body.phone || '',
                package: orderDetails?.package || selectedVariantName || (orderType === 'smm' ? 'SMM Service' : 'Service Package'),
                price: orderDetails?.price || (currency === 'USD' ? `$${normalizedOrderAmount}` : `₹${normalizedOrderAmount}`),
                orderAmount: normalizedOrderAmount,
                orderItems: resolvedOrderItems,
                orderType: orderType,
                serviceId: resolvedServiceId,
                quantity: resolvedQuantity,
                targetLink: resolvedTargetLink,
                instaLink: resolvedTargetLink || orderDetails?.instaLink || '', // backward compatibility
                selectedVariantName: selectedVariantName,
                selectedVariantId: selectedVariantId,
                selectedCountry: selectedCountry,
                selectedQuality: selectedQuality,
                selectedSpeed: selectedSpeed,
                selectedRefill: selectedRefill,
                selectedVariantBasePrice: selectedVariantBasePrice,
                selectedVariantDiscountPercent: selectedVariantDiscountPercent,
                selectedVariantDiscountAmount: selectedVariantDiscountAmount,
                selectedVariantEffectivePrice: selectedVariantEffectivePrice,
                isDripFeed: isDripActive,
                runs: runsVal,
                interval: intervalMins,
                quantityPerRun: qtyPerRun,
                remainingRuns: remainingRunsVal,
                nextRunAt: nextRunTimestamp,
                extraInput: req.body.extraInput || orderDetails?.extraInput || '',
                extraInputType: req.body.extraInputType || orderDetails?.extraInputType || 'none',
                date: new Date().toLocaleString()
            });

            try { if (mongoose.connection.readyState === 1) await newOrder.save(); } catch (e) { }
        }

        if (orderType === 'wallet_topup') {
            const user = await User.findById(resolvedUserId);
            if (user && user.walletStatus !== 'Frozen' && user.walletStatus !== 'Hold') {
                user.walletBalance = (user.walletBalance || 0) + normalizedOrderAmount;
                await user.save();
                const transaction = new Transaction({
                    userId: user._id, type: 'Credit', amount: normalizedOrderAmount, description: 'Wallet Top-up via Razorpay', transactionId: razorpay_payment_id, status: 'Success'
                });
                await transaction.save();
            }
            return res.json({ success: true, message: 'Wallet topped up successfully.', walletBalance: user ? user.walletBalance : 0 });
        }

        if (req.user && normalizeCouponCode(orderDetails?.couponCode)) {
            try {
                await incrementCouponUsageByCode(orderDetails.couponCode);
            } catch (usageErr) {
                console.error('Failed to increment coupon usage after payment verification:', usageErr);
            }
        }

        // 🟢 MAGIC: Generate PDF in memory & Send Email
        try {
            const doc = new PDFDocument({ margin: 0, size: 'A4' });
            let buffers = [];
            doc.on('data', buffers.push.bind(buffers));
            doc.on('end', async () => {
                let pdfData = Buffer.concat(buffers);

                let mailOptions = {
                    from: process.env.EMAIL_USER,
                    to: newOrder.email, // Client ka email jo order form me bhara gaya
                    subject: `Order Confirmed! Your Invoice ${newOrder.orderId} - VibeSphere Media`,
                    text: `Hi ${newOrder.customerName},\n\nThank you for choosing VibeSphere Media! Your payment was successful and your order (${newOrder.orderId}) is now confirmed.\n\nPlease find your official invoice attached to this email.\n\nOur team will contact you shortly to start the work.\n\nRegards,\nTeam VibeSphere`,
                    attachments: [{ filename: `Invoice-${newOrder.orderId}.pdf`, content: pdfData }]
                };

                dispatchWhatsAppInvoice(newOrder); // Execute WhatsApp FIRST

                // Isolate Brevo Email Logic
                try {
                    transporter.sendMail(mailOptions).catch(err => console.error('Background Email Promise Error:', err));
                } catch (brevoErr) {
                    console.error('Brevo Email Execution Error Caught:', brevoErr);
                }

                // IMPORTANT: res.json MUST be here so it waits for PDF generating
                if (activeProvider === 'payu') return res.redirect('/checkout?step=3&status=success&orderId=' + encodeURIComponent(newOrder.orderId) + '&paymentId=' + encodeURIComponent(newOrder.paymentId || '') + '&amount=' + encodeURIComponent(newOrder.finalAmount || newOrder.price || '') + '&method=payu');
                res.json({ success: true, orderId: newOrder.orderId });
            });

            // Make the PDF content (Same as download logic)
            buildProfessionalInvoice(doc, newOrder);

        } catch (emailErr) {
            console.log("Failed to process email", emailErr);
            if (activeProvider === 'payu') return res.redirect('/checkout?step=3&status=success&orderId=' + encodeURIComponent(newOrder.orderId) + '&paymentId=' + encodeURIComponent(newOrder.paymentId || '') + '&amount=' + encodeURIComponent(newOrder.finalAmount || newOrder.price || '') + '&method=payu');
            res.json({ success: true, orderId: newOrder.orderId }); // Fallback response if PDF generation completely fails
        }
    } else {
        res.json({ success: false });
    }
});

// Admin Auth
app.post('/api/login', loginLimiter, async (req, res) => {
    const { email, password } = req.body;

    // Legacy fallback for transition / seeding
    if (!email && password === CURRENT_ADMIN_PASSWORD) {
        const token = jwt.sign({ role: 'Admin' }, process.env.JWT_SECRET, { expiresIn: '2h' });
        res.cookie('token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'Strict',
            maxAge: 2 * 60 * 60 * 1000 // 2 hours
        });
        return res.json({ success: true });
    }

    try {
        if (!email || !password) return res.json({ success: false, message: 'Email and password required' });

        const adminUser = await AdminUser.findOne({ email: email.toLowerCase(), isActive: true });
        if (!adminUser) return res.json({ success: false, message: 'Invalid credentials' });

        const isMatch = await bcrypt.compare(password, adminUser.password);
        if (!isMatch) return res.json({ success: false, message: 'Invalid credentials' });

        const token = jwt.sign({
            role: adminUser.role,
            adminId: adminUser._id,
            name: adminUser.name,
            email: adminUser.email,
            permissions: adminUser.permissions
        }, process.env.JWT_SECRET, { expiresIn: '12h' });

        res.cookie('token', token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'Strict',
            maxAge: 12 * 60 * 60 * 1000 // 12 hours
        });

        res.json({ success: true });
    } catch (err) {
        console.error("Admin login error:", err);
        res.status(500).json({ success: false, message: 'Server error' });
    }
});



// Global Cookie Logout
app.post('/api/auth/logout', (req, res) => {
    res.clearCookie('token', {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'Strict'
    });
    res.json({ success: true, message: "Logged out completely." });
});

// GET Current Session Info (Replacement for /api/client/me)
// Guest-safe: return success=false instead of 401 when no valid session exists.
app.get('/api/auth/me', optionalAuth, (req, res) => {
    if (!req.user) {
        return res.json({ success: false, user: null });
    }

    res.json({
        success: true,
        user: {
            _id: req.user._id || null,
            name: req.user.name || null,
            email: req.user.email || null,
            phone: req.user.phone || null,
            role: req.user.role || 'Client'
        }
    });
});

// GET Current Admin Context via Cookie
app.get('/api/admin/me', (req, res) => {
    const token = req.cookies.token;
    if (!token) return res.status(401).json({ success: false, message: "No active session." });

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (['Admin', 'SuperAdmin', 'SubAdmin'].includes(decoded.role)) {
            res.json({
                success: true, user: {
                    role: decoded.role,
                    adminId: decoded.adminId,
                    name: decoded.name,
                    email: decoded.email,
                    permissions: decoded.permissions || {}
                }
            });
        } else {
            res.status(401).json({ success: false, message: "Role mismatch." });
        }
    } catch (err) {
        res.status(401).json({ success: false, message: "Token invalid or expired." });
    }
});

// ==========================================
// 🛡️ ADMIN MANAGEMENT APIs (SuperAdmin Only)
// ==========================================

app.get('/api/admin/admins', checkAuth, checkSuperAdmin, async (req, res) => {
    try {
        const admins = await AdminUser.find().select('-password').sort({ createdAt: -1 }).lean();
        res.json({ success: true, admins });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.post('/api/admin/admins', checkAuth, checkSuperAdmin, async (req, res) => {
    try {
        const { name, email, password, role, permissions } = req.body;
        if (!name || !email || !password) return res.status(400).json({ success: false, message: 'Missing required fields' });

        const existing = await AdminUser.findOne({ email: email.toLowerCase() });
        if (existing) return res.status(400).json({ success: false, message: 'Email already exists' });

        const hashedPassword = await bcrypt.hash(password, 10);
        const newAdmin = new AdminUser({
            name,
            email: email.toLowerCase(),
            password: hashedPassword,
            role: role || 'SubAdmin',
            permissions: permissions || {}
        });

        await newAdmin.save();
        res.json({ success: true, message: 'Admin created successfully' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.put('/api/admin/admins/:id', checkAuth, checkSuperAdmin, async (req, res) => {
    try {
        const { name, email, password, role, permissions, isActive } = req.body;
        const adminToUpdate = await AdminUser.findById(req.params.id);
        if (!adminToUpdate) return res.status(404).json({ success: false, message: 'Admin not found' });

        if (email && email.toLowerCase() !== adminToUpdate.email) {
            const existing = await AdminUser.findOne({ email: email.toLowerCase() });
            if (existing) return res.status(400).json({ success: false, message: 'Email already in use' });
            adminToUpdate.email = email.toLowerCase();
        }

        if (name) adminToUpdate.name = name;
        if (role) adminToUpdate.role = role;
        if (permissions) adminToUpdate.permissions = permissions;
        if (isActive !== undefined) adminToUpdate.isActive = isActive;
        if (password) adminToUpdate.password = await bcrypt.hash(password, 10);

        // Prevent disabling last SuperAdmin
        if (isActive === false && adminToUpdate.role === 'SuperAdmin') {
            const activeSupers = await AdminUser.countDocuments({ role: 'SuperAdmin', isActive: true });
            if (activeSupers <= 1) return res.status(400).json({ success: false, message: 'Cannot disable the last SuperAdmin' });
        }

        await adminToUpdate.save();
        res.json({ success: true, message: 'Admin updated successfully' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

app.delete('/api/admin/admins/:id', checkAuth, checkSuperAdmin, async (req, res) => {
    try {
        if (req.params.id === req.user.adminId) {
            return res.status(403).json({ success: false, message: 'Self-deletion is strictly prohibited.' });
        }

        const adminToDelete = await AdminUser.findById(req.params.id);
        if (!adminToDelete) return res.status(404).json({ success: false, message: 'Admin not found' });

        if (adminToDelete.role === 'SuperAdmin') {
            const activeSupers = await AdminUser.countDocuments({ role: 'SuperAdmin' });
            if (activeSupers <= 1) return res.status(400).json({ success: false, message: 'Cannot delete the last SuperAdmin' });
        }

        await AdminUser.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: 'Admin deleted successfully' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// GET Current Client Context via Cookie
app.get('/api/client/me', async (req, res) => {
    const token = req.cookies.token;
    if (!token) return res.status(401).json({ success: false, message: "No active session." });

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        if (decoded.role === 'Client') {
            const user = await User.findOne({ email: decoded.email });
            if (!user) {
                console.log(`❌ Client not found: ${decoded.email}`);
                return res.status(401).json({ success: false });
            }
            res.json({ success: true, user: { _id: user._id, name: user.name, email: user.email, phone: user.phone } });
        } else {
            console.log(`⚠️ Role mismatch for ${decoded.email}: Expected Client, got ${decoded.role}`);
            res.status(401).json({ success: false, message: "Role mismatch." });
        }
    } catch (err) {
        console.error("🕵️ Auth Error:", err.message);
        res.status(401).json({ success: false, message: "Token invalid or expired." });
    }
});

app.post('/api/logout', (req, res) => {
    res.clearCookie('token');
    res.json({ success: true, message: "Logged out completely." });
});

// ==========================================
// 💳 USER WALLET API (Client-Facing)
// ==========================================
app.get('/api/user/wallet', checkAuth, async (req, res) => {
    try {
        // Guard: this route is for clients only
        if (req.user.role === 'Admin') {
            return res.status(403).json({ success: false, error: 'Admins do not have a wallet.' });
        }

        const user = await User.findById(req.user._id).select('walletBalance walletId walletStatus name email');
        if (!user) return res.status(404).json({ success: false, error: 'User not found.' });

        const transactions = await Transaction.find({ userId: user._id }).sort({ createdAt: -1 });

        res.json({
            success: true,
            wallet: {
                walletBalance: user.walletBalance || 0,
                walletId: user.walletId || null,
                walletStatus: user.walletStatus || 'Active',
                name: user.name,
                email: user.email
            },
            transactions
        });
    } catch (e) {
        console.error('❌ User Wallet Error:', e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// ==========================================
// 💳 USER WALLET PAYMENTS (Razorpay Top-up)
// ==========================================

// POST /api/payment/create-order
app.post('/api/payment/create-order', checkAuth, async (req, res) => {
    try {
        if (req.user.role === 'Admin') {
            return res.status(403).json({ success: false, error: 'Admins do not have a wallet.' });
        }

        const { amount } = req.body;
        const parsedAmount = Number(amount);
        if (!parsedAmount || isNaN(parsedAmount) || parsedAmount <= 0) {
            return res.status(400).json({ success: false, error: 'Invalid amount. Must be a positive number.' });
        }

        const options = {
            amount: Math.round(parsedAmount * 100), // convert to paise
            currency: 'INR',
            receipt: 'wallet_topup_' + Date.now()
        };

        const razorpayKeyId = process.env.RAZORPAY_KEY_ID;
        if (!razorpayKeyId) {
            return res.status(500).json({ success: false, error: 'Razorpay Key ID missing.' });
        }

        const order = await razorpay.orders.create(options);
        res.json({
            success: true,
            order_id: order.id,
            order,
            razorpayKeyId
        });
    } catch (e) {
        console.error('❌ Wallet Create Order Error:', e);
        res.status(500).json({ success: false, error: e.message || 'Razorpay order creation failed.' });
    }
});

// POST /api/payment/verify
app.post('/api/payment/verify', checkAuth, async (req, res) => {
    try {
        if (req.user.role === 'Admin') {
            return res.status(403).json({ success: false, error: 'Admins do not have a wallet.' });
        }

        const { razorpay_order_id, razorpay_payment_id, razorpay_signature, amount } = req.body;
        const parsedAmount = Number(amount);

        if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature || isNaN(parsedAmount) || parsedAmount <= 0) {
            return res.status(400).json({ success: false, error: 'Missing or invalid parameters.' });
        }

        // Verify signature using crypto
        const body = razorpay_order_id + "|" + razorpay_payment_id;
        const expectedSignature = crypto.createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
            .update(body.toString()).digest('hex');

        if (expectedSignature !== razorpay_signature) {
            return res.status(400).json({ success: false, error: 'Payment signature verification failed.' });
        }

        // Find and update client user
        const user = await User.findById(req.user._id);
        if (!user) {
            return res.status(404).json({ success: false, error: 'User not found.' });
        }

        // Check wallet status first
        if (user.walletStatus === 'Frozen' || user.walletStatus === 'Hold') {
            return res.status(403).json({ success: false, error: 'Your wallet is temporarily restricted.' });
        }

        // Add amount to user's walletBalance
        user.walletBalance = (user.walletBalance || 0) + parsedAmount;
        await user.save();

        // Create transaction history document
        const transaction = new Transaction({
            userId: user._id,
            type: 'Credit',
            amount: parsedAmount,
            description: 'Wallet Top-up via Razorpay',
            transactionId: razorpay_payment_id,
            status: 'Success'
        });
        await transaction.save();

        res.json({
            success: true,
            message: 'Wallet topped up successfully.',
            walletBalance: user.walletBalance
        });
    } catch (e) {
        console.error('❌ Wallet Verify Payment Error:', e);
        res.status(500).json({ success: false, error: e.message || 'Payment verification failed.' });
    }
});

// POST /api/checkout/wallet
app.post('/api/checkout/wallet', checkAuth, async (req, res) => {
    try {
        if (req.user.role === 'Admin') {
            return res.status(403).json({ success: false, error: 'Admins do not have a wallet.' });
        }

        const { amount, baseAmount, orderDetails, isSmm, serviceId, quantity, targetLink, orderType: incomingOrderType } = req.body;
        const couponCode = orderDetails?.couponCode || req.body.couponCode || '';
        const couponModule = orderDetails?.couponModule || req.body.couponModule || (incomingOrderType === 'smm' || orderDetails?.orderType === 'smm' ? 'smm' : 'general');
        const normalizedCouponCode = normalizeCouponCode(couponCode);
        let finalChargeAmount = Number(amount);
        const numericBaseAmount = Number(baseAmount);
        let appliedCouponPricing = null;
        let orderType = 'agency';
        let resolvedServiceId = '';
        let resolvedQuantity = 0;
        let resolvedTargetLink = '';
        let selectedVariantName = '';
        let selectedVariantId = null;
        let selectedCountry = '';
        let selectedQuality = '';
        let selectedSpeed = '';
        let selectedRefill = '';
        let selectedVariantBasePrice = 0;
        let selectedVariantDiscountPercent = 0;
        let selectedVariantDiscountAmount = 0;
        let selectedVariantEffectivePrice = 0;

        const incomingDealToken = String(req.body.dealToken || orderDetails?.dealToken || '').trim().toUpperCase();
        const incomingDealPayMode = String(req.body.dealPayMode || orderDetails?.dealPayMode || 'advance').trim().toLowerCase();
        const incomingDealPayAmount = req.body.dealPayAmount ?? orderDetails?.dealPayAmount ?? null;
        const walletIsSelfSplit = req.body.isCustomSplit === true || req.body.isCustomSplit === 'true' || orderDetails?.isCustomSplit === true || orderDetails?.isCustomSplit === 'true';
        const walletCustomPayAmount = Number(req.body.customPayAmount ?? orderDetails?.customPayAmount ?? 0);
        let walletSelfSplitMeta = null;
        let walletDealDoc = null;
        let walletDealState = null;

        if (isSmm || orderDetails?.isSmm || incomingOrderType === 'smm' || orderDetails?.orderType === 'smm') {
            orderType = 'smm';
            resolvedQuantity = Number(quantity || orderDetails?.quantity || 0);
            resolvedTargetLink = targetLink || orderDetails?.targetLink || orderDetails?.instaLink || '';
            if (typeof resolvedTargetLink === 'string' && resolvedTargetLink.includes(' (Target Country:')) {
                resolvedTargetLink = resolvedTargetLink.split(' (Target Country:')[0];
            }

            const requestedVariantId = orderDetails?.variantId != null ? orderDetails.variantId : req.body.variantId;

            const incomingVariantId = Number(requestedVariantId);
            if (!incomingVariantId) return res.status(400).json({ success: false, error: "Variant ID is missing" });

            const serviceDoc = await SmmService.findOne({ "variants.variantId": incomingVariantId });
            if (!serviceDoc) return res.status(404).json({ success: false, error: "SMM Service not found." });

            const targetVariant = serviceDoc.variants.find(v => v.variantId === incomingVariantId);
            if (!targetVariant) return res.status(404).json({ success: false, error: "Variant data corrupted" });

            resolvedServiceId = serviceDoc.serviceId;
            selectedVariantName = trimSmmText(targetVariant.name);
            selectedVariantId = normalizeSmmServiceIdValue(targetVariant.variantId);
            selectedCountry = trimSmmText(targetVariant.country);
            selectedQuality = selectedVariantName;
            selectedSpeed = trimSmmText(targetVariant.speed);
            selectedRefill = trimSmmText(targetVariant.refill);

            const pricing = getSmmVariantPricing(targetVariant);
            selectedVariantBasePrice = pricing.basePrice;
            selectedVariantDiscountPercent = pricing.discountPercent;
            selectedVariantDiscountAmount = pricing.discountAmount;
            selectedVariantEffectivePrice = pricing.effectivePrice;

            let calculatedPrice = (targetVariant.price / 1000) * resolvedQuantity;
            if (targetVariant.discountPercent && targetVariant.discountPercent > 0) {
                calculatedPrice = calculatedPrice * (1 - (targetVariant.discountPercent / 100));
            }
            finalChargeAmount = parseFloat(calculatedPrice.toFixed(2));

            if (!Number.isFinite(finalChargeAmount) || finalChargeAmount <= 0) {
                return res.status(400).json({ success: false, error: 'Invalid SMM variant price.' });
            }
        } else if (incomingDealToken) {
            walletDealDoc = await CustomDeal.findOne({ token: incomingDealToken });
            walletDealState = resolveDealInstallment(walletDealDoc, {
                payMode: incomingDealPayMode,
                customAmount: incomingDealPayAmount
            });
            finalChargeAmount = walletDealState.payable;
        } else if (isNaN(finalChargeAmount) || finalChargeAmount <= 0) {
            return res.status(400).json({ success: false, error: 'Invalid checkout amount.' });
        }

        if (orderType !== 'smm') {
            return res.status(403).json({ success: false, error: 'Wallet payment is only available for SMM orders.' });
        }

        // Fetch User and check wallet balance
        const user = await User.findById(req.user._id);
        if (!user) {
            return res.status(404).json({ success: false, error: 'User not found.' });
        }

        if (normalizedCouponCode) {
            const couponBaseAmount = Number.isFinite(numericBaseAmount) && numericBaseAmount > 0 ? numericBaseAmount : finalChargeAmount;
            if (!Number.isFinite(couponBaseAmount) || couponBaseAmount <= 0) {
                return res.status(400).json({ success: false, error: 'Original amount is required when applying a coupon.' });
            }

            appliedCouponPricing = await resolveCouponCheckoutPricing({
                code: normalizedCouponCode,
                cartTotal: couponBaseAmount,
                moduleName: couponModule,
                user
            });
            finalChargeAmount = appliedCouponPricing.finalTotal;
            if (orderDetails && typeof orderDetails === 'object') {
                orderDetails.couponCode = appliedCouponPricing.coupon.code;
                orderDetails.couponDiscountAmount = appliedCouponPricing.discountAmount;
                orderDetails.couponFinalTotal = appliedCouponPricing.finalTotal;
                orderDetails.couponModule = appliedCouponPricing.module;
            }
        } else if (!walletDealDoc && walletIsSelfSplit && orderType === 'agency' && Number.isFinite(numericBaseAmount) && numericBaseAmount > 1) {
            finalChargeAmount = numericBaseAmount;
        }

        if (!walletDealDoc && walletIsSelfSplit && orderType === 'agency' && finalChargeAmount > 1) {
            if (Number.isFinite(walletCustomPayAmount) && walletCustomPayAmount >= 1 && walletCustomPayAmount < finalChargeAmount) {
                const projectTot = Number(finalChargeAmount.toFixed(2));
                const advAmt = Number(walletCustomPayAmount.toFixed(2));
                walletSelfSplitMeta = { projectTotal: projectTot, advanceAmount: advAmt };
                finalChargeAmount = advAmt;
            }
        }

        const resolvedOrderItems = Array.isArray(orderDetails?.orderItems) ? orderDetails.orderItems : [];

        if (finalChargeAmount <= 0 && appliedCouponPricing) {
            const freeOrder = await createFreeCheckoutOrder({
                userId: user._id,
                orderDetails,
                orderType,
                resolvedServiceId,
                resolvedQuantity,
                resolvedTargetLink,
                selectedVariantName,
                selectedVariantId,
                selectedCountry,
                selectedQuality,
                selectedSpeed,
                selectedRefill,
                selectedVariantBasePrice,
                selectedVariantDiscountPercent,
                selectedVariantDiscountAmount,
                selectedVariantEffectivePrice,
                isDripActive: false,
                runsVal: 1,
                intervalMins: 0,
                qtyPerRun: 0,
                remainingRunsVal: 0,
                nextRunTimestamp: null,
                resolvedOrderItems,
                currency: orderDetails?.currency || req.body.currency || 'INR',
                couponPricing: appliedCouponPricing
            });

            try {
                await incrementCouponUsageByCode(appliedCouponPricing.coupon.code);
            } catch (usageErr) {
                console.error('Failed to increment coupon usage after free wallet checkout:', usageErr);
            }

            return res.json({
                status: 'success_free',
                success: true,
                message: 'Order placed for free!',
                orderId: freeOrder.orderId
            });
        }

        // Check if wallet is Active
        if (user.walletStatus !== 'Active') {
            return res.status(403).json({ success: false, error: `Your wallet is currently ${user.walletStatus || 'restricted'}.` });
        }

        // Check wallet balance
        if ((user.walletBalance || 0) < finalChargeAmount) {
            return res.status(400).json({ success: false, error: 'Insufficient Wallet Balance.' });
        }

        // Deduct balance
        user.walletBalance = (user.walletBalance || 0) - finalChargeAmount;
        await user.save();

        // Pre-generate Order ID for transaction linking
        const generatedOrderId = "#ORD-" + Math.floor(100000 + Math.random() * 900000);

        const incomingIsDripFeed = req.body.isDripFeed === true || req.body.isDripFeed === 'true' || orderDetails?.isDripFeed === true || orderDetails?.isDripFeed === 'true';
        const incomingRuns = Number(req.body.runs || orderDetails?.runs || 1);
        const incomingInterval = Number(req.body.interval || orderDetails?.interval || 0);

        const isDripActive = (orderType === 'smm') && incomingIsDripFeed;
        const runsVal = isDripActive ? Math.max(2, incomingRuns) : 1;
        const intervalMins = isDripActive ? (incomingInterval * 60) : 0;
        const qtyPerRun = isDripActive ? Math.floor(resolvedQuantity / runsVal) : resolvedQuantity;
        const remainingRunsVal = isDripActive ? runsVal : 0;
        const nextRunTimestamp = isDripActive ? new Date() : null;

        const targetOrderIdForTxn = (walletDealDoc && walletDealDoc.linkedOrderId) ? walletDealDoc.linkedOrderId : generatedOrderId;
        const packageName = walletDealDoc ? walletDealDoc.title : (orderDetails?.package || 'Service Package');
        let txnDescription = walletDealDoc
            ? `${walletDealState?.label || 'Deal Payment'} for ${packageName} (Order ${targetOrderIdForTxn})`
            : `Purchased ${packageName} (Order ${generatedOrderId})`;
        if (orderType === 'smm') {
            const detailParts = [selectedVariantName, selectedCountry, selectedSpeed].filter(Boolean);
            if (detailParts.length) {
                txnDescription = `Purchased ${packageName} (${detailParts.join(', ')}) (Order ${generatedOrderId})`;
            }
        }
        const transaction = new Transaction({
            userId: user._id,
            type: 'Debit',
            amount: finalChargeAmount,
            description: txnDescription,
            status: 'Success'
        });
        const finalTxnId = `#TXN-${transaction._id.toString().slice(-8).toUpperCase()}`;
        transaction.transactionId = finalTxnId;
        await transaction.save();

        if (!walletDealDoc && walletSelfSplitMeta) {
            walletDealDoc = await createUniqueCustomDeal({
                title: orderDetails?.package || 'Custom Split Order',
                clientName: (orderDetails && (orderDetails.customerName || orderDetails.name)) || user.name || 'Valued Customer',
                clientEmail: orderDetails?.email || user.email || '',
                clientPhone: orderDetails?.phone || user.phone || '',
                notes: 'Client Checkout Custom Split (Wallet)',
                totalAmount: walletSelfSplitMeta.projectTotal,
                advanceAmount: walletSelfSplitMeta.advanceAmount,
                currency: orderDetails?.currency || req.body.currency || 'INR',
                createdBy: 'Client Self-Split'
            });
            walletDealState = {
                payable: walletSelfSplitMeta.advanceAmount,
                stage: 'advance',
                label: 'Advance Booking Payment'
            };
        }

        let newOrder = null;
        if (walletDealDoc && walletDealState) {
            const settlement = await applyDealInstallmentSettlement({
                deal: walletDealDoc,
                installmentAmount: finalChargeAmount,
                paymentMethod: 'Wallet',
                paymentId: finalTxnId,
                label: walletDealState.label,
                stage: walletDealState.stage,
                orderPayload: {
                    orderId: generatedOrderId,
                    workStatus: 'Work Pending',
                    status: 'Work Pending',
                    userId: user._id,
                    ...(orderDetails && typeof orderDetails === 'object' ? orderDetails : {}),
                    customerName: (orderDetails && (orderDetails.customerName || orderDetails.name)) || user.name || walletDealDoc.clientName || 'Valued Customer',
                    email: (orderDetails?.email || user.email || walletDealDoc.clientEmail || '').toLowerCase().trim(),
                    phone: orderDetails?.phone || user.phone || walletDealDoc.clientPhone || '',
                    package: walletDealDoc.title,
                    orderItems: resolvedOrderItems,
                    orderType: 'agency',
                    targetLink: resolvedTargetLink,
                    instaLink: resolvedTargetLink || orderDetails?.instaLink || '',
                    date: new Date().toLocaleString()
                }
            });
            newOrder = settlement?.order;
        } else {
            newOrder = new Order({
                orderId: generatedOrderId,
                paymentId: finalTxnId,
                paymentStatus: 'Paid via Wallet',
                workStatus: 'Work Pending',
                status: 'Work Pending',
                userId: user._id,
                ...(orderDetails && typeof orderDetails === 'object' ? orderDetails : {}),
                customerName: (orderDetails && (orderDetails.customerName || orderDetails.name)) || user.name || 'Valued Customer',
                email: (orderDetails?.email || user.email || '').toLowerCase().trim(),
                phone: orderDetails?.phone || user.phone || '',
                package: orderDetails?.package || selectedVariantName || (orderType === 'smm' ? 'SMM Service' : 'Service Package'),
                price: orderDetails?.price || (orderDetails?.currency === 'USD' ? `$${finalChargeAmount}` : `₹${finalChargeAmount}`),
                orderAmount: finalChargeAmount,
                orderItems: resolvedOrderItems,
                orderType: orderType,
                serviceId: resolvedServiceId,
                quantity: resolvedQuantity,
                targetLink: resolvedTargetLink,
                instaLink: resolvedTargetLink || orderDetails?.instaLink || '', // backward compatibility
                selectedVariantName: selectedVariantName,
                selectedVariantId: selectedVariantId,
                selectedCountry: selectedCountry,
                selectedQuality: selectedQuality,
                selectedSpeed: selectedSpeed,
                selectedRefill: selectedRefill,
                selectedVariantBasePrice: selectedVariantBasePrice,
                selectedVariantDiscountPercent: selectedVariantDiscountPercent,
                selectedVariantDiscountAmount: selectedVariantDiscountAmount,
                selectedVariantEffectivePrice: selectedVariantEffectivePrice,
                isDripFeed: isDripActive,
                runs: runsVal,
                interval: intervalMins,
                quantityPerRun: qtyPerRun,
                remainingRuns: remainingRunsVal,
                nextRunAt: nextRunTimestamp,
                extraInput: req.body.extraInput || orderDetails?.extraInput || '',
                extraInputType: req.body.extraInputType || orderDetails?.extraInputType || 'none',
                date: new Date().toLocaleString()
            });

            if (mongoose.connection.readyState === 1) {
                await newOrder.save();
            }
        }

        if (normalizeCouponCode(orderDetails?.couponCode)) {
            try {
                await incrementCouponUsageByCode(orderDetails.couponCode);
            } catch (usageErr) {
                console.error('Failed to increment coupon usage after wallet checkout:', usageErr);
            }
        }

        // Generate PDF and Send Invoice Email (Background process with callback)
        try {
            const doc = new PDFDocument({ margin: 0, size: 'A4' });
            let buffers = [];
            doc.on('data', buffers.push.bind(buffers));
            doc.on('end', async () => {
                let pdfData = Buffer.concat(buffers);

                let mailOptions = {
                    from: process.env.EMAIL_USER,
                    to: newOrder.email || user.email,
                    subject: `Order Confirmed! Your Invoice ${newOrder.orderId} - VibeSphere Media`,
                    text: `Hi ${newOrder.customerName || user.name},\n\nThank you for choosing VibeSphere Media! Your payment was successful using your VibeSphere Wallet, and your order (${newOrder.orderId}) is now confirmed.\n\nPlease find your official invoice attached to this email.\n\nOur team will contact you shortly to start the work.\n\nRegards,\nTeam VibeSphere`,
                    attachments: [{ filename: `Invoice-${newOrder.orderId}.pdf`, content: pdfData }]
                };

                dispatchWhatsAppInvoice(newOrder); // Execute WhatsApp FIRST for Wallet

                // Isolate Brevo Email Logic
                try {
                    transporter.sendMail(mailOptions).catch(err => console.error('Background Email Promise Error:', err));
                } catch (brevoErr) {
                    console.error('Brevo Email Execution Error Caught:', brevoErr);
                }

                res.json({ success: true, orderId: newOrder.orderId, transactionId: transaction.transactionId });
            });

            buildProfessionalInvoice(doc, newOrder);
        } catch (emailErr) {
            console.log("Failed to process email", emailErr);
            res.json({ success: true, orderId: newOrder.orderId, transactionId: transaction.transactionId }); // Fallback response
        }
    } catch (e) {
        console.error('❌ Wallet Checkout Error:', e);
        res.status(e.status || 500).json({ success: false, error: e.message || 'Wallet checkout failed.' });
    }
});

// POST /api/billing/apply-coupon
app.post('/api/billing/apply-coupon', optionalAuth, async (req, res) => {
    try {
        console.log('--- COUPON API HIT ---');
        console.log('User ID:', req.user ? (req.user._id || req.user.role || 'UNKNOWN') : 'NO USER');
        console.log('Payload Received:', req.body);

        if (!req.user) {
            return res.status(401).json({ error: 'Please login first to apply promo codes.' });
        }

        const pricing = await resolveCouponCheckoutPricing({
            code: req.body?.code,
            cartTotal: req.body?.cartTotal,
            moduleName: req.body?.module,
            user: req.user
        });

        res.json({
            success: true,
            module: pricing.module,
            cartTotal: pricing.cartTotal,
            discountAmount: pricing.discountAmount,
            finalTotal: pricing.finalTotal,
            coupon: {
                code: pricing.coupon.code,
                discountType: pricing.coupon.discountType,
                discountValue: pricing.coupon.discountValue,
                maxDiscountAmount: pricing.coupon.maxDiscountAmount,
                minOrderValue: pricing.coupon.minOrderValue,
                applicableModules: pricing.coupon.applicableModules,
                usageLimit: pricing.coupon.usageLimit,
                usageCount: pricing.coupon.usageCount,
                isGlobal: pricing.coupon.isGlobal,
                expiryDate: pricing.coupon.expiryDate || null,
                expiresAt: pricing.coupon.expiresAt || null
            }
        });
    } catch (e) {
        console.error('❌ Apply Coupon Error:', e);
        res.status(e.status || 500).json({ success: false, error: e.message || 'Failed to apply coupon.' });
    }
});

// ==========================================
// 💳 PAYMENT GATEWAY ADMIN ROUTES
// ==========================================
app.get('/api/admin/gateways', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        let existingManual = await PaymentGateway.findOne({ gatewayId: 'manual-upi' }).lean();
        if (!existingManual) {
            existingManual = await PaymentGateway.create({
                gatewayId: 'manual-upi',
                isActive: true,
                apiKey: 'manual-upi',
                apiSecret: 'manual-upi',
                minOrder: 1,
                maxOrder: 100000,
                upiId: String(process.env.MANUAL_UPI_ID || '').trim(),
                payeeName: 'VibeSphere',
                qrImageUrl: ''
            });
        }
        const gateways = await PaymentGateway.find().lean();

        // Mask the apiSecret before sending to frontend
        const maskedGateways = gateways.map(gw => ({
            ...gw,
            apiSecret: gw.apiSecret ? 'sk_live_********' : ''
        }));

        res.json({ success: true, gateways: maskedGateways });
    } catch (error) {
        console.error('Error fetching gateways:', error);
        res.status(500).json({ success: false, error: 'Failed to fetch gateways' });
    }
});

app.post('/api/admin/gateways', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }

        const { gatewayId, isActive, minOrder, maxOrder, upiId, payeeName, qrImageUrl } = req.body;
        const cleanGatewayId = String(gatewayId || '').trim().toLowerCase();

        if (!cleanGatewayId) return res.status(400).json({ success: false, error: 'gatewayId is required' });

        const updateFields = {
            isActive: !!isActive,
            minOrder: Number(minOrder) || 0,
            maxOrder: Number(maxOrder) || 0
        };
        if (upiId !== undefined) updateFields.upiId = String(upiId || '').trim();
        if (payeeName !== undefined) updateFields.payeeName = String(payeeName || 'VibeSphere').trim() || 'VibeSphere';
        if (qrImageUrl !== undefined) updateFields.qrImageUrl = String(qrImageUrl || '').trim();

        const updated = await PaymentGateway.findOneAndUpdate(
            { gatewayId: cleanGatewayId },
            {
                $set: updateFields,
                $setOnInsert: { apiKey: cleanGatewayId, apiSecret: cleanGatewayId }
            },
            { new: true, upsert: true }
        ).lean();

        res.json({
            success: true,
            gateway: {
                ...updated,
                apiSecret: updated?.apiSecret ? 'sk_live_********' : ''
            }
        });
    } catch (error) {
        console.error('Error saving gateway:', error);
        res.status(500).json({ success: false, error: 'Failed to save gateway' });
    }
});

app.post('/api/admin/gateways/manual-upi/upload-qr', checkAuth, upload.single('qrImage'), async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }
        if (!req.file) {
            return res.status(400).json({ success: false, error: 'Please select a QR image file to upload.' });
        }

        let qrImageUrl = '';
        if (process.env.CLOUDINARY_CLOUD_NAME) {
            qrImageUrl = await uploadToCloudinary(req.file.buffer, req.file.originalname, req.file.mimetype, {
                folder: 'vibesphere-payments',
                preserveTransparentLogo: true
            });
        } else if (process.env.IMGBB_API_KEY) {
            qrImageUrl = await uploadToImgBB(req.file.buffer.toString('base64'));
        }
        if (!qrImageUrl) {
            const mime = req.file.mimetype || 'image/png';
            qrImageUrl = `data:${mime};base64,${req.file.buffer.toString('base64')}`;
        }

        await PaymentGateway.findOneAndUpdate(
            { gatewayId: 'manual-upi' },
            {
                $set: { qrImageUrl },
                $setOnInsert: { isActive: true, apiKey: 'manual-upi', apiSecret: 'manual-upi', minOrder: 1, maxOrder: 100000, payeeName: 'VibeSphere' }
            },
            { new: true, upsert: true }
        );

        res.json({ success: true, qrImageUrl, message: 'Manual UPI QR uploaded successfully!' });
    } catch (error) {
        console.error('Manual QR upload error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to upload QR image.' });
    }
});

app.get('/api/admin/coupons', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }

        const coupons = await Coupon.find().sort({ createdAt: -1 }).lean();
        res.json({
            success: true,
            coupons: coupons.map((coupon) => formatCouponAdminResponse(coupon))
        });
    } catch (e) {
        console.error('Error in GET /api/admin/coupons:', e);
        res.status(500).json({ success: false, error: e.message || 'Failed to fetch coupons.' });
    }
});

app.post('/api/admin/coupons', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }

        const code = normalizeCouponCode(req.body?.code);
        const discountType = trimSmmText(req.body?.discountType).toLowerCase() === 'fixed' ? 'fixed' : 'percent';
        const discountValue = Number(req.body?.discountValue);
        const maxDiscountAmount = normalizeCouponAmount(req.body?.maxDiscountAmount, 0);
        const minOrderValue = normalizeCouponAmount(req.body?.minOrderValue, 0);
        const usageLimit = normalizeCouponLimit(req.body?.usageLimit, 0);
        const applicableModules = normalizeCouponModules(req.body?.applicableModules, { defaultToAll: true });
        const expiryDate = normalizeCouponExpiryDate(req.body?.expiryDate);
        const restrictedEmail = String(req.body?.restrictedEmail || '').trim().toLowerCase();
        let isGlobalUser = true;
        let allowedUsers = [];

        if (!code) {
            return res.status(400).json({ success: false, error: 'Coupon code is required.' });
        }

        if (!Number.isFinite(discountValue) || discountValue <= 0) {
            return res.status(400).json({ success: false, error: 'Discount value must be a positive number.' });
        }

        if (discountType === 'percent' && discountValue > 100) {
            return res.status(400).json({ success: false, error: 'Percent discounts cannot exceed 100.' });
        }

        const existing = await Coupon.findOne({ code: new RegExp(`^${escapeRegex(code)}$`, 'i') }).lean();
        if (existing) {
            return res.status(409).json({ success: false, error: 'A coupon with this code already exists.' });
        }

        if (restrictedEmail) {
            const targetUser = await User.findOne({ email: new RegExp(`^${escapeRegex(restrictedEmail)}$`, 'i') }).select('_id email').lean();
            if (!targetUser) {
                return res.status(404).json({ success: false, error: 'User with this email not found in database.' });
            }

            isGlobalUser = false;
            allowedUsers = [targetUser._id];
        }

        const coupon = await Coupon.create({
            code,
            discountType,
            discountValue: Number(discountValue.toFixed(2)),
            maxDiscountAmount,
            minOrderValue,
            applicableModules,
            usageLimit,
            usageCount: 0,
            expiryDate,
            expiresAt: expiryDate,
            isGlobal: applicableModules.includes('all'),
            isGlobalUser,
            allowedUsers
        });

        res.json({
            success: true,
            coupon: formatCouponAdminResponse(coupon.toObject())
        });
    } catch (e) {
        console.error('Error in POST /api/admin/coupons:', e);
        if (e && e.code === 11000) {
            return res.status(409).json({ success: false, error: 'A coupon with this code already exists.' });
        }
        res.status(500).json({ success: false, error: e.message || 'Failed to create coupon.' });
    }
});

app.delete('/api/admin/coupons/:id', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }

        const deleted = await Coupon.findByIdAndDelete(req.params.id);
        if (!deleted) {
            return res.status(404).json({ success: false, error: 'Coupon not found.' });
        }

        res.json({ success: true, message: 'Coupon deleted successfully.' });
    } catch (e) {
        console.error('Error in DELETE /api/admin/coupons/:id:', e);
        res.status(500).json({ success: false, error: e.message || 'Failed to delete coupon.' });
    }
});

app.put('/api/admin/coupons/:id/toggle', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }

        const coupon = await Coupon.findById(req.params.id);
        if (!coupon) {
            return res.status(404).json({ success: false, error: 'Coupon not found.' });
        }

        coupon.isActive = !coupon.isActive;
        await coupon.save();

        res.json({
            success: true,
            coupon: formatCouponAdminResponse(coupon.toObject())
        });
    } catch (e) {
        console.error('Error in PUT /api/admin/coupons/:id/toggle:', e);
        res.status(500).json({ success: false, error: e.message || 'Failed to update coupon status.' });
    }
});


app.get('/api/admin/orders', checkAuth, async (req, res) => {
    try {
        const type = String(req.query.type || '').trim().toLowerCase();
        let query = {};
        if (type === 'smm') {
            query = { orderType: 'smm' };
        } else if (type === 'agency') {
            query = {
                $or: [
                    { orderType: 'agency' },
                    { orderType: { $exists: false } },
                    { orderType: null }
                ]
            };
        }
        const limitNum = parseInt(req.query.limit, 10);
        const pageNum = Math.max(1, parseInt(req.query.page, 10) || 1);
        if (Number.isFinite(limitNum) && limitNum > 0) {
            const safeLimit = Math.min(limitNum, 500);
            const skip = (pageNum - 1) * safeLimit;
            const [orders, total] = await Promise.all([
                Order.find(query).sort({ _id: -1 }).skip(skip).limit(safeLimit).lean(),
                Order.countDocuments(query)
            ]);
            return res.json({ success: true, orders, total, page: pageNum, limit: safeLimit });
        }
        const orders = await Order.find(query).sort({ _id: -1 }).lean();
        res.json(orders);
    } catch (err) { res.status(500).json({ error: "Fetch Failed" }); }
});
// ==========================================
// 📥 INVOICE DOWNLOAD API
// ==========================================
// ==========================================
// 📥 INVOICE DOWNLOAD API (Updated)
// ==========================================
app.get('/api/download-invoice/:orderId', async (req, res) => {
    try {
        const order = await Order.findOne({ orderId: req.params.orderId });
        if (!order) return res.status(404).send("Order not found");

        // Margin 0 zaroori hai full-width header ke liye
        const doc = new PDFDocument({ margin: 0, size: 'A4' });

        res.setHeader('Content-disposition', `attachment; filename=VibeSphere_Invoice_${order.orderId}.pdf`);
        res.setHeader('Content-type', 'application/pdf');
        doc.pipe(res);

        // Naya Premium Design call karo
        buildProfessionalInvoice(doc, order);
    } catch (e) {
        console.error("PDF Error:", e);
        res.status(500).send("Error generating invoice");
    }
});
// 🟢 1. UPDATE STATUS API (SMART COMMISSION ENGINE)
app.post('/api/admin/update-status', checkAuth, async (req, res) => {
    const { id, status, workStatus } = req.body;
    const rawWorkStatus = String(workStatus || status || '').trim() || 'Work Pending';
    const nextWorkStatus = rawWorkStatus === 'Processing' ? 'In Progress' : rawWorkStatus;

    try {
        const order = await Order.findOne({ orderId: id });
        if (!order) return res.status(404).json({ success: false, message: "Order not found" });

        // 🟢 COMMISSION ENGINE LOGIC
        if (nextWorkStatus === 'Completed' && String(order.workStatus || order.status || '').trim() !== 'Completed' && order.assignedStaff) {
            // Price ko safely clean karo (Agar blank ho toh 0 maan lo)
            let rawPrice = order.price ? order.price.toString() : "0";
            let cleanPrice = parseFloat(rawPrice.replace(/[^\d.]/g, '')) || 0;
            let commission = cleanPrice * 0.20; // 20% cut

            if (commission > 0) {
                await Staff.findOneAndUpdate(
                    { email: order.assignedStaff },
                    { $inc: { totalEarnings: commission, pendingPayout: commission } }
                );
                order.commissionValue = commission;
            }
        }

        order.workStatus = nextWorkStatus;
        order.status = nextWorkStatus; // compatibility alias for legacy UI/code paths
        if (nextWorkStatus === 'Completed' && !order.completedAt) {
            order.completedAt = new Date();
        }
        const updatedOrder = await order.save();

        // Client dashboard live signal
        if (updatedOrder && updatedOrder.email) {
            io.to(updatedOrder.email).emit('status_updated', {
                orderId: updatedOrder.orderId,
                status: updatedOrder.workStatus,
                paymentStatus: updatedOrder.paymentStatus,
                package: updatedOrder.package
            });
        }

        // 🟢 REAL-TIME SYNC
        io.emit('order_updated', updatedOrder);

        res.json({ success: true, message: "Status Updated!" });
    } catch (error) {
        console.error("Update Status Error:", error);
        res.status(500).json({ success: false });
    }
});

// Admin Update Payment Status / Method / Reference
app.post('/api/admin/orders/:orderId/payment', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user.role)) {
            return res.status(403).json({ success: false, error: 'Unauthorized admin access.' });
        }

        const rawOrderId = req.params.orderId;
        const order = await Order.findOne({ orderId: rawOrderId });
        if (!order) {
            return res.status(404).json({ success: false, error: 'Order not found.' });
        }

        const ALLOWED_PAYMENT_STATUSES = ['Paid', 'Paid via Wallet', 'Pending', 'Failed', 'Rejected', 'Refunded'];
        const rawPayStatus = String(req.body?.paymentStatus || '').trim();
        const matchedStatus = ALLOWED_PAYMENT_STATUSES.find((s) => s.toLowerCase() === rawPayStatus.toLowerCase());
        if (!matchedStatus) {
            return res.status(400).json({ success: false, error: 'Invalid paymentStatus. Allowed: ' + ALLOWED_PAYMENT_STATUSES.join(', ') });
        }

        const nextMethod = String(req.body?.paymentMethod ?? '').trim();
        const nextPaymentId = String(req.body?.paymentId ?? '').trim();
        const autoForward = req.body?.autoForward === true;

        order.paymentStatus = matchedStatus;
        if (nextMethod) order.paymentMethod = nextMethod;
        if (req.body?.paymentId !== undefined) order.paymentId = nextPaymentId;

        const currWork = String(order.workStatus || order.status || '').trim();
        const currWorkLower = currWork.toLowerCase();

        if (['Failed', 'Rejected'].includes(matchedStatus)) {
            if (!currWork || ['pending', 'work pending', 'in progress', 'processing'].includes(currWorkLower)) {
                order.workStatus = 'Cancelled';
                order.status = 'Cancelled';
            }
            if (!order.cancelReason || /unavailable|maintenance/i.test(order.cancelReason)) {
                order.cancelReason = 'Payment verification failed. Your payment proof could not be verified — please pay again or contact support with your UTR.';
            }
        } else if (isOrderPaymentPaid(matchedStatus)) {
            if (['cancelled', 'canceled'].includes(currWorkLower) && /payment\s*verification\s*failed/i.test(String(order.cancelReason || ''))) {
                order.workStatus = 'Work Pending';
                order.status = 'Work Pending';
                order.cancelReason = '';
            } else if (!currWork || currWorkLower === 'pending') {
                order.workStatus = 'Work Pending';
                order.status = 'Work Pending';
            }
        } else if (matchedStatus === 'Refunded') {
            order.refundStatus = 'Refunded';
            if (!order.refundedAt) order.refundedAt = new Date();
        }

        let updatedOrder = await order.save();
        let forwardResult = null;
        if (autoForward && updatedOrder.orderType === 'smm' && isOrderPaymentPaid(updatedOrder.paymentStatus) && !updatedOrder.providerOrderId) {
            forwardResult = await tryAutoForwardSmmOrderToProvider(updatedOrder.orderId, { forceRetry: true }).catch((e) => ({ ok: false, error: e.message }));
            updatedOrder = await Order.findOne({ orderId: rawOrderId }) || updatedOrder;
        }

        if (updatedOrder && updatedOrder.email) {
            io.to(updatedOrder.email).emit('status_updated', {
                orderId: updatedOrder.orderId,
                status: updatedOrder.workStatus,
                paymentStatus: updatedOrder.paymentStatus,
                package: updatedOrder.package
            });
        }
        io.emit('order_updated', updatedOrder);

        const fwdMsg = forwardResult?.ok
            ? ` & forwarded to ${forwardResult.providerName} (#${forwardResult.providerOrderId})`
            : (forwardResult && forwardResult.ok === false ? ` (Provider forward skipped/failed: ${forwardResult.error || forwardResult.reason})` : '');

        res.json({
            success: true,
            order: updatedOrder,
            forwardResult,
            message: `Payment updated to ${matchedStatus} for ${updatedOrder.orderId}${fwdMsg}`
        });
    } catch (error) {
        console.error('Admin Payment Update Error:', error);
        res.status(500).json({ success: false, error: error.message || 'Failed to update payment.' });
    }
});

// 🟢 2. ASSIGN ORDER API (WITH TYPO CHECK & RETROACTIVE COMMISSION)
app.post('/api/admin/assign-order', checkAuth, async (req, res) => {
    try {
        const { orderId, staffEmail } = req.body;
        const order = await Order.findOne({ orderId });
        if (!order) return res.json({ success: false, message: "Order not found" });

        const cleanEmail = staffEmail.toLowerCase().trim();
        const now = Date.now();
        const reassignmentWindowMs = 24 * 60 * 60 * 1000;

        // 🛡️ NAYA FIX: Pehle check karo ki ye email exist bhi karta hai ya nahi?
        const staffExists = await Staff.findOne({ email: cleanEmail });
        if (!staffExists) {
            return res.json({ success: false, message: "Staff account not found! Email ki spelling check karo." });
        }

        if (order.assignedStaff === cleanEmail) {
            return res.json({ success: true, message: 'Order is already assigned to this staff member.' });
        }

        const isReassignment = Boolean(order.assignedStaff && order.assignedStaff !== cleanEmail);
        if (isReassignment && order.assignedAt) {
            const assignedAtMs = new Date(order.assignedAt).getTime();
            if (Number.isFinite(assignedAtMs) && (now - assignedAtMs) > reassignmentWindowMs) {
                return res.status(400).json({ success: false, message: 'Cannot reassign after 24 hours' });
            }
        }

        order.assignedStaff = cleanEmail;
        order.assignedAt = new Date(now);

        // 🚀 SUPER FIX: Agar order pehle se Completed hai, toh assignment ke waqt hi commission de do!
        if ((order.workStatus === 'Completed' || order.status === 'Completed') && (!order.commissionValue || order.commissionValue === 0)) {
            let rawPrice = order.price ? order.price.toString() : "0";
            let cleanPrice = parseFloat(rawPrice.replace(/[^\d.]/g, '')) || 0;
            let commission = cleanPrice * 0.20;

            if (commission > 0) {
                await Staff.findOneAndUpdate(
                    { email: cleanEmail },
                    { $inc: { totalEarnings: commission, pendingPayout: commission } }
                );
                order.commissionValue = commission;
            }
        }

        const updatedOrder = await order.save();

        // 🟢 REAL-TIME SYNC
        io.emit('order_assigned', updatedOrder);

        // 📱 WhatsApp Notification
        sendTargetedMessage('ORDER_CREATED', `📦 *Order Assigned* 📦\n\n*Order ID:* ${order.orderId}\n*Service:* ${order.service || 'N/A'}\n*Assigned To:* ${cleanEmail}\n\nPlease check your dashboard for details.`).catch(err => console.error("WhatsApp Dispatch Error:", err));

        res.json({
            success: true,
            message: isReassignment
                ? 'Order reassigned successfully. Assignment timer reset.'
                : 'Staff assigned successfully.'
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, error: "Error assigning staff" });
    }
});
// --- BLOG API ROUTES ---

// ==========================================
// ✍️ BLOG MANAGEMENT APIs
// ==========================================

function slugifyBlogText(value) {
    return String(value || '')
        .toLowerCase()
        .trim()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_-]+/g, '-')
        .replace(/^-+|-+$/g, '');
}

async function resolveUniqueBlogSlug(rawSlug, title, excludeId = null) {
    let baseSlug = slugifyBlogText(rawSlug) || slugifyBlogText(title) || `blog-${Date.now()}`;
    let candidate = baseSlug;
    let suffix = 1;

    while (true) {
        const query = excludeId
            ? { slug: candidate, _id: { $ne: excludeId } }
            : { slug: candidate };
        const existing = await Blog.findOne(query).select('_id').lean();
        if (!existing) return candidate;
        candidate = `${baseSlug}-${suffix++}`;
    }
}

const VIEWER_IMAGE_HOSTS = new Set([
    'ibb.co',
    'www.ibb.co',
    'ibb.co.com',
    'www.ibb.co.com',
    'imgur.com',
    'www.imgur.com',
    'postimg.cc',
    'www.postimg.cc',
    'prnt.sc',
    'www.prnt.sc'
]);

function extractEmbeddedImageUrlFromMarkup(rawInput) {
    const raw = String(rawInput || '').trim();
    if (!raw) return '';
    // Extract from pasted HTML <img src="..."> or ImgBB HTML embed code
    const htmlImgMatch = raw.match(/<img\b[^>]*\bsrc=["']([^"']+)["']/i);
    if (htmlImgMatch?.[1]) return htmlImgMatch[1].replace(/&amp;/g, '&').trim();
    // Extract from pasted BBCode [img]...[/img]
    const bbMatch = raw.match(/\[img\](https?:\/\/[^\s\[]+?)\[\/img\]/i);
    if (bbMatch?.[1]) return bbMatch[1].trim();
    // Extract from pasted Markdown ![alt](url)
    const mdMatch = raw.match(/!\[[^\]]*\]\((https?:\/\/[^\s)]+)\)/i);
    if (mdMatch?.[1]) return mdMatch[1].trim();
    return raw;
}

function normalizeExternalImageUrl(rawUrl) {
    let url = extractEmbeddedImageUrlFromMarkup(rawUrl);
    if (!url) return '';
    if (url.startsWith('data:image/') || url.startsWith('/')) return url;

    if (!/^https?:\/\//i.test(url)) {
        if (/^\/\//.test(url)) {
            url = `https:${url}`;
        } else if (/^[a-z0-9.-]+\.[a-z]{2,}(\/|$)/i.test(url)) {
            url = `https://${url}`;
        }
    }

    try {
        const parsed = new URL(url);
        const host = parsed.hostname.toLowerCase();

        // Google Drive share/view/open links -> direct image thumbnail URL
        if (host === 'drive.google.com') {
            const fileMatch = parsed.pathname.match(/\/file\/d\/([^/]+)/);
            const idParam = parsed.searchParams.get('id');
            const fileId = (fileMatch && fileMatch[1]) || idParam;
            if (fileId) {
                return `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1600`;
            }
        }

        // Dropbox share links -> direct raw image
        if (host === 'www.dropbox.com' || host === 'dropbox.com') {
            parsed.searchParams.delete('dl');
            parsed.searchParams.set('raw', '1');
            return parsed.toString();
        }

        return parsed.toString();
    } catch (_err) {
        return url;
    }
}

async function resolveBlogImageUrl(rawUrl) {
    const normalized = normalizeExternalImageUrl(rawUrl);
    if (!normalized || normalized.startsWith('data:image/') || normalized.startsWith('/')) {
        return normalized;
    }

    let parsed;
    try {
        parsed = new URL(normalized);
    } catch (_err) {
        return normalized;
    }

    if (!['http:', 'https:'].includes(parsed.protocol)) return normalized;

    const host = parsed.hostname.toLowerCase();
    if (!VIEWER_IMAGE_HOSTS.has(host)) return normalized;

    // Fetch allowed image-hosting viewer pages (like https://ibb.co/XXXX or ibb.co.com/XXXX) to extract the direct image URL
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
        const response = await fetch(normalized, {
            signal: controller.signal,
            redirect: 'follow',
            headers: {
                'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
                'Accept-Language': 'en-US,en;q=0.9'
            }
        });
        const contentType = response.headers.get('content-type') || '';
        if (contentType.startsWith('image/')) return response.url || normalized;
        if (!response.ok) return normalized;

        const html = await response.text();
        const patterns = [
            /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i,
            /<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i,
            /<link[^>]+rel=["']image_src["'][^>]+href=["']([^"']+)["']/i,
            /<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i,
            /<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i
        ];

        for (const regex of patterns) {
            const match = html.match(regex);
            if (match && match[1] && /^https?:\/\//i.test(match[1])) {
                return match[1].replace(/&amp;/g, '&').trim();
            }
        }

        if (host.includes('ibb.co')) {
            const ibbMatches = html.match(/https?:\/\/i\.ibb\.co(?:\.com)?\/[^\s"'<>]+/gi) || [];
            const fullCandidate = ibbMatches.find(u => !/logo|avatar|favicon|slogo/i.test(u)) || ibbMatches[0];
            if (fullCandidate) return fullCandidate.replace(/&amp;/g, '&').trim();
        }
    } catch (err) {
        console.warn('⚠️ Image viewer URL resolve skipped:', err.message);
    } finally {
        clearTimeout(timer);
    }

    return normalized;
}

// 0. Upload Blog Cover Image (Admin Only — returns clean JSON on multer size/type errors too)
app.post('/api/admin/blogs/upload-image', (req, res) => {
    upload.single('image')(req, res, async (multerErr) => {
        if (multerErr) {
            const msg = multerErr.code === 'LIMIT_FILE_SIZE'
                ? 'Image is too large (max 10 MB allowed).'
                : (multerErr.message || 'Invalid file upload request.');
            return res.status(400).json({ success: false, error: msg });
        }
        try {
            const file = req.file;
            if (!file) {
                return res.status(400).json({ success: false, error: 'No image file uploaded.' });
            }
            const isValidImageMime = Boolean(file.mimetype && file.mimetype.startsWith('image/'));
            const isValidImageExt = /\.(png|jpe?g|webp|gif|svg|heic|avif|bmp)$/i.test(file.originalname || '');
            if (!isValidImageMime && !isValidImageExt) {
                return res.status(400).json({ success: false, error: 'Only image files are allowed.' });
            }

            const imageUrl = await uploadBlogCoverImage(file.buffer, file.originalname, file.mimetype);
            res.json({ success: true, imageUrl });
        } catch (error) {
            console.error('Error uploading blog cover image:', error);
            res.status(500).json({ success: false, error: error.message || 'Image upload failed' });
        }
    });
});

// 0b. Resolve Viewer Image Link (e.g. ibb.co/xxx, ibb.co.com/xxx, Google Drive, Dropbox) to Direct Image URL
app.post('/api/admin/blogs/resolve-image-url', async (req, res) => {
    try {
        const rawUrl = String(req.body?.url || '').trim();
        if (!rawUrl) {
            return res.status(400).json({ success: false, error: 'Image URL is required.' });
        }
        const normalized = normalizeExternalImageUrl(rawUrl);
        const imageUrl = await resolveBlogImageUrl(normalized);
        let stillViewerPage = false;
        try {
            stillViewerPage = VIEWER_IMAGE_HOSTS.has(new URL(imageUrl).hostname.toLowerCase());
        } catch (_e) { }
        res.json({
            success: true,
            imageUrl,
            resolved: imageUrl !== rawUrl && !stillViewerPage,
            unresolvedViewer: stillViewerPage
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message || 'Failed to resolve image URL' });
    }
});

// ==========================================
// 🤖 MULTI-AI AUTO BLOG WRITER + VERIFIER + SCHEDULER
// ==========================================
const AUTO_BLOG_CATEGORY_COVER_POOLS = {
    'Digital Marketing': [
        'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1499750310107-5fef28a66643?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1556761175-5973dc0f32e7?auto=format&fit=crop&w=1200&q=80'
    ],
    'Web Development': [
        'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1461749280684-dccba630e2f6?auto=format&fit=crop&w=1200&q=80'
    ],
    'Instagram Growth': [
        'https://images.unsplash.com/photo-1611162617474-5b21e879e113?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1499750310107-5fef28a66643?auto=format&fit=crop&w=1200&q=80'
    ],
    'Business Tips': [
        'https://images.unsplash.com/photo-1556761175-5973dc0f32e7?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1499750310107-5fef28a66643?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1460925895917-afdab827c52f?auto=format&fit=crop&w=1200&q=80'
    ],
    'Tech News': [
        'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1555066931-4365d14bab8c?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1461749280684-dccba630e2f6?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?auto=format&fit=crop&w=1200&q=80'
    ],
    'General': [
        'https://images.unsplash.com/photo-1499750310107-5fef28a66643?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1498050108023-c5249f4df085?auto=format&fit=crop&w=1200&q=80',
        'https://images.unsplash.com/photo-1556761175-5973dc0f32e7?auto=format&fit=crop&w=1200&q=80'
    ]
};

// Track recently selected AI blog images in-memory so consecutive draft-mode runs don't reuse the same image before saving
const recentAiPickedImageKeys = [];

function normalizeBlogMediaUrlKey(rawUrl) {
    const clean = String(rawUrl || '').trim().replace(/&amp;/g, '&');
    if (!clean) return '';
    try {
        const parsed = new URL(clean);
        const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
        const pathname = parsed.pathname.replace(/\/+$/, '');
        // Treat same Unsplash photo ID with different crop/size params as identical
        if (host === 'images.unsplash.com') {
            return `https://images.unsplash.com${pathname}`;
        }
        return `https://${host}${pathname}${parsed.search}`;
    } catch (_e) {
        return clean.replace(/\/+$/, '').toLowerCase();
    }
}

function rememberRecentAiBlogImages(urls = []) {
    urls.forEach((raw) => {
        const key = normalizeBlogMediaUrlKey(raw);
        if (!key) return;
        const existingIdx = recentAiPickedImageKeys.indexOf(key);
        if (existingIdx !== -1) recentAiPickedImageKeys.splice(existingIdx, 1);
        recentAiPickedImageKeys.push(key);
    });
    while (recentAiPickedImageKeys.length > 60) {
        recentAiPickedImageKeys.shift();
    }
}

function extractBlogContentImageUrls(html) {
    const urls = [];
    const text = String(html || '');
    if (!text) return urls;
    const regex = /<img\b[^>]*\bsrc=(?:(["'])([^"']+)\1|([^\s>]+))/gi;
    let match;
    while ((match = regex.exec(text)) !== null) {
        const found = String(match[2] || match[3] || '').trim();
        if (found) urls.push(found);
    }
    return urls;
}

async function collectUsedBlogImageUsage({ extraExcludeUrls = [] } = {}) {
    const usedSet = new Set();
    const usageCounts = new Map();
    const recordUrl = (raw) => {
        const key = normalizeBlogMediaUrlKey(raw);
        if (!key) return;
        usedSet.add(key);
        usageCounts.set(key, (usageCounts.get(key) || 0) + 1);
    };

    try {
        const blogs = await Blog.find({}, 'image content').sort({ date: -1 }).limit(300).lean();
        for (const b of blogs) {
            if (b?.image) recordUrl(b.image);
            if (b?.content) {
                extractBlogContentImageUrls(b.content).forEach(recordUrl);
            }
        }
    } catch (err) {
        console.warn('⚠️ [AutoBlog] Could not load existing blog images for deduplication:', err.message);
    }

    recentAiPickedImageKeys.forEach((key) => {
        if (!key) return;
        usedSet.add(key);
        if (!usageCounts.has(key)) usageCounts.set(key, 1);
    });

    (Array.isArray(extraExcludeUrls) ? extraExcludeUrls : []).forEach(recordUrl);
    return { usedSet, usageCounts };
}

function pickUnusedFallbackCover(category = 'General', usedSet = new Set(), usageCounts = new Map()) {
    const primaryPool = AUTO_BLOG_CATEGORY_COVER_POOLS[category] || AUTO_BLOG_CATEGORY_COVER_POOLS.General;
    const allPools = [
        ...primaryPool,
        ...Object.entries(AUTO_BLOG_CATEGORY_COVER_POOLS)
            .filter(([cat]) => cat !== category)
            .flatMap(([, list]) => list)
    ];

    const seenCandidate = new Set();
    const uniquePool = [];
    for (const url of allPools) {
        const key = normalizeBlogMediaUrlKey(url);
        if (!key || seenCandidate.has(key)) continue;
        seenCandidate.add(key);
        uniquePool.push({ url, key });
    }

    const unused = uniquePool.find((item) => !usedSet.has(item.key));
    if (unused) return unused.url;

    // If all fallback covers have already been used once, pick the least-used one from this category
    let best = primaryPool[0];
    let minCount = Infinity;
    for (const url of primaryPool) {
        const count = usageCounts.get(normalizeBlogMediaUrlKey(url)) || 0;
        if (count < minCount) {
            minCount = count;
            best = url;
        }
    }
    return best || AUTO_BLOG_CATEGORY_COVER_POOLS.General[0];
}

function getAiBlogProviderPool() {
    const pool = [];
    if (process.env.GEMINI_API_KEY) {
        pool.push({ family: 'google', type: 'google', model: 'gemini-3.1-flash-lite-preview', name: 'Google [gemini-3.1-flash-lite-preview]' });
    }
    if (process.env.GROQ_API_KEY) {
        pool.push({ family: 'groq', type: 'groq', model: 'qwen/qwen3.8-27b', name: 'Groq [qwen/qwen3.8-27b]' });
        pool.push({ family: 'groq', type: 'groq', model: 'openai/gpt-oss-120b', name: 'Groq [openai/gpt-oss-120b]' });
        pool.push({ family: 'groq', type: 'groq', model: 'openai/gpt-oss-20b', name: 'Groq [openai/gpt-oss-20b]' });
    }
    if (process.env.GEMINI_API_KEY) {
        pool.push({ family: 'google', type: 'google', model: 'gemma-4-31b-it', name: 'Google [gemma-4-31b-it]' });
    }
    if (process.env.OPENROUTER_API_KEY) {
        pool.push({ family: 'openrouter', type: 'openrouter', model: 'google/gemma-4-31b-it:free', name: 'OpenRouter [google/gemma-4-31b-it:free]' });
    }
    return pool;
}

function throwIfBlogAiAborted(signal) {
    if (signal && signal.aborted) {
        const err = new Error('AI blog generation cancelled by user.');
        err.code = 'ABORTED_BY_USER';
        throw err;
    }
}

async function callSingleBlogAiProvider(provider, prompt, { temperature = 0.7, maxTokens = 3200, timeoutMs = 25000, signal = null } = {}) {
    throwIfBlogAiAborted(signal);
    const ctrl = new AbortController();
    let abortedExternally = false;
    const onExternalAbort = () => {
        abortedExternally = true;
        ctrl.abort();
    };
    if (signal) {
        if (signal.aborted) onExternalAbort();
        else signal.addEventListener('abort', onExternalAbort, { once: true });
    }
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        if (provider.type === 'google') {
            const res = await fetch(
                `https://generativelanguage.googleapis.com/v1beta/models/${provider.model}:generateContent?key=${process.env.GEMINI_API_KEY}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{ role: 'user', parts: [{ text: prompt }] }],
                        generationConfig: { temperature, maxOutputTokens: maxTokens }
                    }),
                    signal: ctrl.signal
                }
            );
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(data.error?.message || `Google HTTP ${res.status}`);
            const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
            if (!text) throw new Error('empty_response');
            return text;
        }

        if (provider.type === 'groq') {
            const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${process.env.GROQ_API_KEY}`
                },
                body: JSON.stringify({
                    model: provider.model,
                    messages: [{ role: 'user', content: prompt }],
                    temperature,
                    max_tokens: maxTokens
                }),
                signal: ctrl.signal
            });
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(data.error?.message || `Groq HTTP ${res.status}`);
            const text = data.choices?.[0]?.message?.content?.trim();
            if (!text) throw new Error('empty_response');
            return text;
        }

        if (provider.type === 'openrouter') {
            const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
                    'HTTP-Referer': 'https://vibespheremedia.in',
                    'X-Title': 'VibeSphere AI Blog Poster'
                },
                body: JSON.stringify({
                    model: provider.model,
                    messages: [{ role: 'user', content: prompt }],
                    temperature,
                    max_tokens: maxTokens
                }),
                signal: ctrl.signal
            });
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(data.error?.message || `OpenRouter HTTP ${res.status}`);
            const text = data.choices?.[0]?.message?.content?.trim();
            if (!text) throw new Error('empty_response');
            return text;
        }

        throw new Error('Unknown provider type');
    } catch (err) {
        if (abortedExternally || signal?.aborted) {
            throwIfBlogAiAborted({ aborted: true });
        }
        throw err;
    } finally {
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onExternalAbort);
    }
}

function parseBlogAiJson(rawText) {
    const text = String(rawText || '').trim();
    if (!text) throw new Error('Empty AI response');

    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidate = fenced ? fenced[1].trim() : text;
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
        throw new Error('AI response did not contain a valid JSON object');
    }
    const jsonSlice = candidate.slice(firstBrace, lastBrace + 1);
    return JSON.parse(jsonSlice);
}

function isAutoBlogCategoryValue(rawCategory) {
    return /^(auto|auto\s*\(.*\)|automatic|dynamic)$/i.test(String(rawCategory || '').trim());
}

function toTitleCaseCategory(clean) {
    return clean
        .split(/\s+/)
        .filter(Boolean)
        .map((word) => {
            if (/^[A-Z0-9]{2,5}$/.test(word)) return word;
            if (/^e-?commerce$/i.test(word)) return 'E-Commerce';
            return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
        })
        .join(' ');
}

function normalizeBlogCategoryChoice(rawCategory, fallback = 'General') {
    const knownCategories = [
        'Digital Marketing',
        'Web Development',
        'Instagram Growth',
        'Business Tips',
        'Tech News',
        'College News',
        'Education',
        'Career Tips',
        'General'
    ];
    const clean = String(rawCategory || '')
        .replace(/[\r\n\t<>|[\]{}]+/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim()
        .slice(0, 40);

    if (!clean || isAutoBlogCategoryValue(clean)) {
        return fallback;
    }

    const exact = knownCategories.find(c => c.toLowerCase() === clean.toLowerCase());
    if (exact) return exact;

    if (/^(insta|instagram|ig)\b/i.test(clean) && /growth|reel|social/i.test(clean)) return 'Instagram Growth';
    if (/^(web\s*dev|web\s*development)$/i.test(clean)) return 'Web Development';
    if (/^(digital\s*marketing|seo\s*&?\s*marketing)$/i.test(clean)) return 'Digital Marketing';
    if (/^(business\s*tips?)$/i.test(clean)) return 'Business Tips';
    if (/^(tech\s*news)$/i.test(clean)) return 'Tech News';
    if (/^(college|university|campus)\s*(news|updates?)?$/i.test(clean)) return 'College News';

    return toTitleCaseCategory(clean);
}

const AUTO_BLOG_LENGTH_SPECS = {
    short: {
        key: 'short',
        label: 'Short (~450–600 words)',
        minWords: 450,
        maxWords: 600,
        maxTokens: 2200,
        timeoutMs: 25000,
        structureHint: '3-4 concise sections, crisp bullet points, and quick actionable takeaways.'
    },
    medium: {
        key: 'medium',
        label: 'Medium (~800–1100 words)',
        minWords: 800,
        maxWords: 1100,
        maxTokens: 3400,
        timeoutMs: 30000,
        structureHint: '5-6 well-paced sections with practical details and balanced pros/cons.'
    },
    long: {
        key: 'long',
        label: 'Long / In-Depth (~1400–1800 words)',
        minWords: 1400,
        maxWords: 1800,
        maxTokens: 5200,
        timeoutMs: 42000,
        structureHint: '7-9 thorough sections with deep breakdowns, comparisons, FAQs, and real review insights.'
    },
    comprehensive: {
        key: 'comprehensive',
        label: 'Mega Guide (~2200–2800 words)',
        minWords: 2200,
        maxWords: 2800,
        maxTokens: 7500,
        timeoutMs: 55000,
        structureHint: '10+ comprehensive pillar-style sections, detailed checklists, pros/cons, and a thorough FAQ block.'
    }
};

function resolveBlogLengthSpec(rawLength, customWords = 0) {
    const clean = String(rawLength || '').trim().toLowerCase();
    const numericWords = clean === 'custom' ? Number(customWords) : Number(clean);
    if (Number.isFinite(numericWords) && numericWords >= 250) {
        const clamped = Math.min(4000, Math.round(numericWords));
        const minW = Math.max(250, Math.round(clamped * 0.85));
        const maxW = Math.min(4200, Math.round(clamped * 1.15));
        return {
            key: `custom:${clamped}`,
            label: `Custom (~${clamped} words)`,
            minWords: minW,
            maxWords: maxW,
            maxTokens: Math.min(8192, Math.max(2000, Math.round(maxW * 2.6))),
            timeoutMs: clamped >= 1800 ? 55000 : clamped >= 1100 ? 40000 : 28000,
            structureHint: `Target approximately ${clamped} words with clear <h2>/<h3> subsections.`
        };
    }
    return AUTO_BLOG_LENGTH_SPECS[clean] || AUTO_BLOG_LENGTH_SPECS.medium;
}

function countHtmlWords(html) {
    const plain = String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    return plain ? plain.split(' ').length : 0;
}

function isCleanRealImageCandidate(url) {
    if (!url || !/^https?:\/\//i.test(url)) return false;
    // Block stock watermarks, social proxies, rival blog infographics/posters, YouTube thumbnails & low-res thumbnails
    if (/shutterstock|istockphoto|alamy|gettyimages|dreamstime|123rf|depositphotos|vecteezy|fbsbx|lookaside/i.test(url)) {
        return false;
    }
    if (/guidevera|edufever|collegedekho|getmyuni|zollege|leverageedu|mycollegebuddy|ytimg\.com|youtu\.be|\/_next\/image/i.test(url)) {
        return false;
    }
    if (/\.svg(\?|$)|favicon|logo-icon|sprite|\/logo[._-]|default-avatar|avatar\.|badge/i.test(url)) return false;
    if (/\/pdf\/fee\/|_\d{2,3}x\d{2,3}\.(?:jpg|jpeg|png|webp)|\/(?:poster|infographic|thumbnail|banner)[_-]?\d*\./i.test(url)) return false;
    return true;
}

function scoreRealImageCandidate(url, meta = {}) {
    let score = 0;
    try {
        const parsed = new URL(url);
        const host = parsed.hostname.toLowerCase();
        const fullPath = `${host}${parsed.pathname}`.toLowerCase();
        if (/\.(edu|ac)\.in$|\.(edu|gov|org)$|wikimedia\.org|wikipedia\.org/.test(host)) score += 60;
        if (/campus|building|college|university|lab|classroom|library|exterior|gallery|about-us|hero/.test(fullPath)) score += 20;
        if (/\/blog\/|\/blogs\/|\/wp-content\/uploads\/.*(?:top|best|vs|list)/i.test(fullPath)) score -= 35;
        if (/careers360|shiksha\.com|collegedunia\.com/.test(host)) score -= 15;
    } catch (_e) { }
    if (Number(meta?.imageWidth || 0) >= 600) score += 20;
    else if (Number(meta?.imageWidth || 0) >= 450) score += 10;
    return score;
}

function extractCleanImageEntityQuery(topic) {
    const clean = String(topic || '').trim();
    if (!clean) return '';
    return clean
        .replace(/\b(?:vs\.?|versus|top\s*\d+|best|honest|review|reviews|pros\s*(?:and|&)?\s*cons|good\s*or\s*not|comparison|compare|guide|for\s+[a-z0-9+]+|in\s+20\d{2}|20\d{2})\b/gi, ' ')
        .replace(/[?!:|,/]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

async function verifyImageHasNoRivalBranding(imageUrl, subjectHint = '') {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5500);
    let buf = null;
    let ctype = '';
    try {
        const res = await fetch(imageUrl, {
            method: 'GET',
            signal: ctrl.signal,
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; VibeSphereBot/1.0)' }
        });
        ctype = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (!res.ok || !/^image\/(jpeg|jpg|png|webp)$/i.test(ctype)) {
            return { ok: false, reason: 'invalid_content_type' };
        }
        const ab = await res.arrayBuffer();
        if (!ab || ab.byteLength < 6000 || ab.byteLength > 4 * 1024 * 1024) {
            return { ok: false, reason: 'invalid_size' };
        }
        buf = Buffer.from(ab);
    } catch (_err) {
        return { ok: false, reason: 'fetch_failed' };
    } finally {
        clearTimeout(timer);
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    if (!geminiKey || !buf) {
        return { ok: true, reason: 'bytes_verified_no_vision_key' };
    }

    const vCtrl = new AbortController();
    const vTimer = setTimeout(() => vCtrl.abort(), 7500);
    try {
        const visionPrompt = `Inspect this image candidate for a blog post${subjectHint ? ` about "${subjectHint}"` : ''}.
Return ONLY valid JSON: {"clean": true|false, "reason": "short 5-word reason"}.
Set clean=false if ANY of these are true:
1) It is a third-party blog graphic, coaching ad, ranking poster, or infographic with large overlay marketing text (like "TOP 10...", "BEST COLLEGES...").
2) It displays another website/blog/YouTube/brand logo or watermark (e.g. Guidevera, Shiksha, Collegedunia, Careers360, coaching institute logos).
3) It is a fee table screenshot, tiny blurry graphic, or unrelated meme.
Set clean=true ONLY if it is a genuine real-world photograph or clean official campus/product/editorial photo without rival blog branding.`;

        const res = await fetch(
            `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite-preview:generateContent?key=${geminiKey}`,
            {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                signal: vCtrl.signal,
                body: JSON.stringify({
                    contents: [{
                        role: 'user',
                        parts: [
                            { text: visionPrompt },
                            { inlineData: { mimeType: ctype, data: buf.toString('base64') } }
                        ]
                    }],
                    generationConfig: { temperature: 0.1, maxOutputTokens: 120 }
                })
            }
        );
        if (!res.ok) return { ok: true, reason: 'vision_http_fallback' };
        const data = await res.json();
        const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
        const parsed = parseBlogAiJson(text);
        if (parsed && typeof parsed.clean === 'boolean') {
            return { ok: parsed.clean, reason: String(parsed.reason || '') };
        }
        return { ok: true, reason: 'vision_unparsed_fallback' };
    } catch (_e) {
        return { ok: true, reason: 'vision_timeout_fallback' };
    } finally {
        clearTimeout(vTimer);
    }
}

async function pickVerifiedRealImageUrls(candidates = [], maxCount = 4, { subjectHint = '', verifyVision = true, excludeUrls = null } = {}) {
    if (maxCount <= 0) return [];
    const excludedKeys = new Set();
    if (excludeUrls) {
        for (const raw of excludeUrls) {
            const key = normalizeBlogMediaUrlKey(raw);
            if (key) excludedKeys.add(key);
        }
    }

    const seen = new Set();
    const normalized = [];
    for (const rawItem of candidates) {
        const cleanUrl = String(typeof rawItem === 'string' ? rawItem : rawItem?.url || '').trim();
        const urlKey = normalizeBlogMediaUrlKey(cleanUrl);
        if (!cleanUrl || !urlKey || seen.has(urlKey) || excludedKeys.has(urlKey) || !isCleanRealImageCandidate(cleanUrl)) continue;
        seen.add(urlKey);
        const meta = typeof rawItem === 'object' ? rawItem : {};
        normalized.push({ url: cleanUrl, score: scoreRealImageCandidate(cleanUrl, meta) });
    }
    normalized.sort((a, b) => b.score - a.score);

    const picked = [];
    const maxAttempts = Math.min(normalized.length, Math.max(16, maxCount * 5));
    for (let i = 0; i < maxAttempts && picked.length < maxCount; i++) {
        const candidateUrl = normalized[i].url;
        const check = verifyVision
            ? await verifyImageHasNoRivalBranding(candidateUrl, subjectHint)
            : { ok: true };
        if (check.ok) {
            picked.push(candidateUrl);
        } else if (check.reason && check.reason !== 'fetch_failed' && check.reason !== 'invalid_size') {
            console.log(`🖼️ [AutoBlog Image Guard] Rejected (${check.reason}): ${candidateUrl}`);
        }
    }
    return picked;
}

async function pickFirstReachableImageUrl(candidates = []) {
    const urls = await pickVerifiedRealImageUrls(candidates, 1, { verifyVision: false });
    return urls[0] || '';
}

async function fetchSerperSearch(query, { type = 'search', num = 6 } = {}) {
    const key = process.env.SERPER_API_KEY;
    if (!key) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 9000);
    try {
        const endpoint = type === 'images' ? 'https://google.serper.dev/images' : 'https://google.serper.dev/search';
        const res = await fetch(endpoint, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-API-KEY': key
            },
            body: JSON.stringify({ q: query, gl: 'in', hl: 'en', num }),
            signal: ctrl.signal
        });
        if (!res.ok) throw new Error(`Serper HTTP ${res.status}`);
        return await res.json();
    } finally {
        clearTimeout(timer);
    }
}

async function fetchTavilySearch(query) {
    const key = process.env.TAVILY_API_KEY;
    if (!key) return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 12000);
    try {
        const res = await fetch('https://api.tavily.com/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                api_key: key,
                query,
                search_depth: 'advanced',
                include_answer: true,
                include_images: true,
                max_results: 6
            }),
            signal: ctrl.signal
        });
        if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);
        return await res.json();
    } finally {
        clearTimeout(timer);
    }
}

async function fetchGoogleNewsRssItems(query, limit = 5) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
        const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-IN&gl=IN&ceid=IN:en`;
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) return [];
        const xml = await res.text();
        const items = [...xml.matchAll(/<item>[\s\S]*?<title>([\s\S]*?)<\/title>[\s\S]*?(?:<pubDate>([\s\S]*?)<\/pubDate>)?[\s\S]*?<\/item>/gi)];
        return items.slice(0, limit).map((m) => ({
            title: String(m[1] || '').replace(/<!\[CDATA\[|\]\]>/g, '').trim(),
            pubDate: String(m[2] || '').trim()
        })).filter(i => i.title);
    } catch (_e) {
        return [];
    } finally {
        clearTimeout(timer);
    }
}

async function fetchWikimediaImageCandidates(query) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6000);
    try {
        const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrnamespace=6&gsrlimit=5&prop=imageinfo&iiprop=url|mime&format=json`;
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) return [];
        const data = await res.json();
        const pages = Object.values(data?.query?.pages || {});
        return pages
            .map(p => p?.imageinfo?.[0])
            .filter(info => info?.url && /^image\/(jpeg|jpg|png|webp)$/i.test(info.mime || ''))
            .map(info => info.url);
    } catch (_e) {
        return [];
    } finally {
        clearTimeout(timer);
    }
}

async function fetchPageSnippetViaJina(targetUrl) {
    if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) return '';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6500);
    try {
        const res = await fetch(`https://r.jina.ai/${targetUrl}`, {
            headers: { 'Accept': 'text/plain' },
            signal: ctrl.signal
        });
        if (!res.ok) return '';
        const text = await res.text();
        return String(text || '').replace(/\s+/g, ' ').trim().slice(0, 1800);
    } catch (_e) {
        return '';
    } finally {
        clearTimeout(timer);
    }
}

function extractComparisonSubjects(topic) {
    const clean = String(topic || '').trim();
    if (!clean) return [];

    // Strip common trailing qualifiers like "for BPT", "in India", ": honest review", "? which is better"
    const stripped = clean
        .replace(/(?:\s*[:|\-?].*|\s+(?:for|in|review|comparison|which\s+is\s+better)\s+.*)$/i, '')
        .trim();

    if (/\b(?:vs\.?|versus|compared\s+to)\b/i.test(stripped)) {
        const parts = stripped
            .split(/\s+(?:vs\.?|versus|compared\s+to)\s+|,\s*/i)
            .map(s => s.replace(/^(?:compare|between)\s+/i, '').trim())
            .filter(s => s.length >= 2 && s.length <= 70);
        if (parts.length >= 2) return parts.slice(0, 5);
    }

    const compareCommaMatch = clean.match(/^(?:compare|comparison\s+of|between)\s+(.+)/i);
    if (compareCommaMatch) {
        const parts = compareCommaMatch[1]
            .replace(/(?:\s*[:|\-?].*|\s+(?:for|in)\s+.*)$/i, '')
            .split(/\s*(?:,|&|\band\b|\bor\b)\s*/i)
            .map(s => s.trim())
            .filter(s => s.length >= 2 && s.length <= 70);
        if (parts.length >= 2) return parts.slice(0, 5);
    }

    return [];
}

function isMultiComparisonTopic(topic, compareSubjects = []) {
    if (Array.isArray(compareSubjects) && compareSubjects.length >= 2) return true;
    return /\b(?:top\s*\d+|best\s+.{3,45}\s+(?:in|for)|compare|comparison|vs\.?|versus)\b/i.test(String(topic || ''));
}

function classifyResearchPlatform(url) {
    try {
        const host = new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
        if (host.includes('reddit.com')) return 'Reddit';
        if (host.includes('shiksha.com')) return 'Shiksha';
        if (host.includes('collegedunia.com')) return 'Collegedunia';
        if (host.includes('quora.com')) return 'Quora';
        if (host.includes('youtube.com') || host.includes('youtu.be')) return 'YouTube';
        if (host.includes('trustpilot.com') || host.includes('g2.com') || host.includes('capterra.com')) return 'Review Site';
        return host;
    } catch (_e) {
        return 'Web';
    }
}

function escapeHtmlAttr(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/"/g, '&quot;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

const BLOG_TOPIC_STOPWORDS = new Set([
    'a', 'an', 'the', 'and', 'or', 'for', 'of', 'in', 'on', 'to', 'with', 'by', 'from', 'is', 'are', 'was',
    'be', 'how', 'what', 'why', 'when', 'which', 'best', 'top', 'guide', 'complete', 'ultimate', 'honest',
    'review', 'reviews', 'vs', 'versus', 'compare', 'comparison', 'tips', 'tricks', 'strategies', 'ways',
    '2024', '2025', '2026', '2027', 'india', 'indian', 'your', 'you', 'new', 'latest'
]);

function extractTopicMeaningfulTokens(text) {
    const clean = String(text || '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    if (!clean) return [];
    return clean.split(' ').filter((w) => w.length >= 2 && !BLOG_TOPIC_STOPWORDS.has(w));
}

function checkBlogTopicCannibalization(candidateTopic, existingTitles = [], threshold = 0.62) {
    const candTokens = extractTopicMeaningfulTokens(candidateTopic);
    if (!candTokens.length) return { isDuplicate: false, matchedTitle: '', score: 0 };
    const candSet = new Set(candTokens);

    let bestScore = 0;
    let bestTitle = '';
    for (const rawTitle of existingTitles) {
        const title = String(rawTitle || '').trim();
        if (!title) continue;
        const titleTokens = extractTopicMeaningfulTokens(title);
        if (!titleTokens.length) continue;
        const titleSet = new Set(titleTokens);

        let overlap = 0;
        for (const t of candSet) {
            if (titleSet.has(t)) overlap += 1;
        }
        const unionSize = candSet.size + titleSet.size - overlap;
        const jaccard = unionSize > 0 ? (overlap / unionSize) : 0;
        const minContainment = overlap / Math.min(candSet.size, titleSet.size);
        const combined = Math.max(jaccard, (jaccard * 0.5) + (minContainment * 0.5));

        if (combined > bestScore) {
            bestScore = combined;
            bestTitle = title;
        }
    }

    return {
        isDuplicate: bestScore >= threshold,
        matchedTitle: bestTitle,
        score: Number(bestScore.toFixed(2))
    };
}

function canMirrorExternalBlogImages() {
    return Boolean(hasCloudinaryConfig() || process.env.IMGBB_API_KEY);
}

async function mirrorExternalImageToCloudOrImgBB(imageUrl, labelHint = 'blog-media') {
    const clean = String(imageUrl || '').trim();
    if (!clean || !/^https?:\/\//i.test(clean) || !canMirrorExternalBlogImages()) return clean;
    // Skip re-uploading if already hosted on our Cloudinary or ImgBB CDN
    if (/res\.cloudinary\.com|i\.ibb\.co/i.test(clean)) return clean;

    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8500);
    try {
        const res = await fetch(clean, {
            method: 'GET',
            signal: ctrl.signal,
            headers: { 'User-Agent': 'Mozilla/5.0 (compatible; VibeSphereBot/1.0)' }
        });
        const ctype = String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (!res.ok || !/^image\/(jpeg|jpg|png|webp|gif)$/i.test(ctype)) {
            return clean;
        }
        const ab = await res.arrayBuffer();
        if (!ab || ab.byteLength < 4000 || ab.byteLength > 8 * 1024 * 1024) {
            return clean;
        }
        const ext = ctype.split('/')[1] === 'jpeg' ? 'jpg' : (ctype.split('/')[1] || 'jpg');
        const safeBase = String(labelHint || 'blog').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'blog';
        const hostedUrl = await uploadBlogCoverImage(Buffer.from(ab), `${safeBase}.${ext}`, ctype);
        return hostedUrl || clean;
    } catch (err) {
        console.warn(`⚠️ [AutoBlog Mirror] Skipped mirroring ${clean}:`, err.message);
        return clean;
    } finally {
        clearTimeout(timer);
    }
}

async function mirrorInlineBlogImages(html, labelHint = 'blog') {
    const rawHtml = String(html || '');
    if (!rawHtml || !canMirrorExternalBlogImages()) return { html: rawHtml, mirroredCount: 0 };

    const urls = [...new Set(extractBlogContentImageUrls(rawHtml).filter((u) => /^https?:\/\//i.test(u)))];
    if (!urls.length) return { html: rawHtml, mirroredCount: 0 };

    const replacements = new Map();
    await Promise.all(urls.map(async (u, idx) => {
        const hosted = await mirrorExternalImageToCloudOrImgBB(u, `${labelHint}-inline-${idx + 1}`);
        if (hosted && hosted !== u) {
            replacements.set(u, hosted);
        }
    }));

    if (!replacements.size) return { html: rawHtml, mirroredCount: 0 };
    const updatedHtml = rawHtml.replace(/<img\b([^>]*?)src=(["'])([^"']+)\2([^>]*)>/gi, (full, pre, q, src, post) => {
        const nextUrl = replacements.get(src) || replacements.get(src.replace(/&amp;/g, '&'));
        if (!nextUrl) return full;
        return `<img${pre}src=${q}${nextUrl}${q}${post}>`;
    });
    return { html: updatedHtml, mirroredCount: replacements.size };
}

function buildFallbackSocialCaption({ title = '', category = '', slug = '', tags = '', metaDesc = '' } = {}) {
    const siteBase = String(process.env.PUBLIC_SITE_URL || 'https://vibespheremedia.in').replace(/\/+$/, '');
    const liveUrl = slug ? `${siteBase}/blog/${slug}` : siteBase;
    const tagTokens = String(tags || category || 'DigitalMarketing,Blog')
        .split(',')
        .map((t) => t.trim().replace(/[^a-zA-Z0-9]+/g, ''))
        .filter(Boolean)
        .slice(0, 4)
        .map((t) => `#${t}`);
    const summary = String(metaDesc || '').trim();
    return [
        `🚀 ${String(title || 'New Blog Post').trim()}`,
        summary ? `\n${summary}` : '',
        `\n👉 Read full breakdown: ${liveUrl}`,
        tagTokens.length ? `\n${tagTokens.join(' ')}` : ''
    ].join('').trim();
}

async function sendAutoBlogWhatsAppAlert({
    title = '',
    slug = '',
    category = '',
    status = 'Published',
    socialCaption = '',
    source = 'scheduled',
    errorMessage = '',
    isFailure = false,
    targetNumber = ''
} = {}) {
    try {
        const rawNumber = String(targetNumber || process.env.ADMIN_WHATSAPP_NUMBER || '').trim();
        if (!rawNumber || !whatsappApi) return { sent: false, reason: 'no_number' };

        let cleaned = rawNumber.replace(/\D/g, '');
        if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
        if (cleaned.length === 10) cleaned = '91' + cleaned;
        if (!cleaned) return { sent: false, reason: 'invalid_number' };

        const siteBase = String(process.env.PUBLIC_SITE_URL || 'https://vibespheremedia.in').replace(/\/+$/, '');
        const liveUrl = slug ? `${siteBase}/blog/${slug}` : siteBase;

        const msg = isFailure
            ? `⚠️ *AI Auto-Blog Failed (${source})*\n\n*Topic/Title:* ${title || 'Auto-selected'}\n*Category:* ${category || 'General'}\n*Error:* ${errorMessage || 'Unknown error'}\n\nCheck AI Blog Studio → AI History & Tracker in Admin Panel.`
            : `✅ *New AI Blog ${status} (${source})*\n\n*Title:* ${title}\n*Category:* ${category || 'General'}\n*Link:* ${liveUrl}\n\n*Ready Social Caption:*\n${socialCaption || buildFallbackSocialCaption({ title, category, slug })}`;

        const res = await whatsappApi.sendTextMessage(cleaned, msg);
        return { sent: Boolean(res?.success), reason: res?.error || '' };
    } catch (err) {
        console.warn('⚠️ [AutoBlog WhatsApp Alert] Failed:', err.message);
        return { sent: false, reason: err.message };
    }
}

function buildBlogTocAndFaqSchema(html) {
    const rawHtml = String(html || '');
    if (!rawHtml) return { htmlWithIds: '', tocItems: [], faqEntities: [] };

    const tocItems = [];
    let secIdx = 0;
    const htmlWithIds = rawHtml.replace(/<h2\b([^>]*)>([\s\S]*?)<\/h2>/gi, (full, attrs, inner) => {
        const plain = String(inner || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
        if (!plain) return full;
        if (/Sources\s*(?:&amp;|&)?\s*Community\s*References/i.test(plain)) {
            return full;
        }
        secIdx += 1;
        const idMatch = String(attrs || '').match(/\bid=(["'])([^"']+)\1/i);
        const anchorId = idMatch?.[2] || `sec-${secIdx}`;
        tocItems.push({ id: anchorId, text: plain });
        if (idMatch?.[2]) return full;
        return `<h2${attrs || ''} id="${anchorId}">${inner}</h2>`;
    });

    const faqEntities = [];
    const seenQuestions = new Set();
    const addFaq = (qRaw, aRaw) => {
        const q = String(qRaw || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
        const a = String(aRaw || '').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
        if (!q || !a || !q.endsWith('?') || q.length < 8 || a.length < 15) return;
        const key = q.toLowerCase();
        if (seenQuestions.has(key)) return;
        seenQuestions.add(key);
        faqEntities.push({
            '@type': 'Question',
            name: q,
            acceptedAnswer: {
                '@type': 'Answer',
                text: a
            }
        });
    };

    // Pattern 1: <h3>Question?</h3> followed by <p>Answer</p> (stop at first </h3> before checking ?)
    for (const m of htmlWithIds.matchAll(/<h3\b[^>]*>([\s\S]*?)<\/h3>\s*<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
        addFaq(m[1], m[2]);
    }
    // Pattern 2: <p><strong>Question?</strong></p><p>Answer</p>
    for (const m of htmlWithIds.matchAll(/<p\b[^>]*>\s*<strong>([\s\S]*?)<\/strong>\s*<\/p>\s*<p\b[^>]*>([\s\S]*?)<\/p>/gi)) {
        addFaq(m[1], m[2]);
    }
    // Pattern 3: <li><strong>Question?</strong> Answer</li>
    for (const m of htmlWithIds.matchAll(/<li\b[^>]*>\s*<strong>([\s\S]*?)<\/strong>[\s:—-]*([\s\S]*?)<\/li>/gi)) {
        addFaq(m[1], m[2]);
    }

    return {
        htmlWithIds,
        tocItems,
        faqEntities: faqEntities.slice(0, 10)
    };
}

function sanitizeAndEnforceVerifiedLinks(html, verifiedSources = [], verifiedImages = [], allowedInternalSlugs = new Set()) {
    const rawHtml = String(html || '').trim();
    if (!rawHtml) return '';
    const allowedMap = new Map();
    verifiedSources.forEach((src) => {
        const u = String(src?.url || '').trim();
        if (u) allowedMap.set(u.replace(/\/+$/, ''), u);
    });
    const allowedImageMap = new Map();
    verifiedImages.forEach((imgUrl) => {
        const u = String(imgUrl || '').trim();
        if (u) allowedImageMap.set(u.replace(/\/+$/, ''), u);
    });
    const slugSet = allowedInternalSlugs instanceof Set ? allowedInternalSlugs : new Set();

    let sanitized = rawHtml.replace(/<a\b([^>]*?)href=(["'])([^"']+)\2([^>]*)>([\s\S]*?)<\/a>/gi, (_full, _pre, _q, href, _post, innerText) => {
        const cleanHref = String(href || '').trim().replace(/&amp;/g, '&');
        // Allow verified internal /blog/<slug> links
        const internalMatch = cleanHref.match(/^(?:https?:\/\/(?:www\.)?vibespheremedia\.in)?\/blog\/([a-z0-9-]+)\/?$/i);
        if (internalMatch?.[1]) {
            const slugKey = internalMatch[1].toLowerCase();
            if (slugSet.has(slugKey)) {
                return `<a href="/blog/${slugKey}">${innerText}</a>`;
            }
            return innerText;
        }
        if (!/^https?:\/\//i.test(cleanHref)) return innerText;
        const normalizedKey = cleanHref.replace(/\/+$/, '');
        const matchedUrl = allowedMap.get(normalizedKey);
        if (!matchedUrl) return innerText;
        return `<a href="${matchedUrl}" target="_blank" rel="noopener nofollow">${innerText}</a>`;
    });

    // Enforce only verified live-research URLs inside <img> tags (drop hallucinated/broken tags cleanly)
    sanitized = sanitized.replace(/<figure\b[^>]*>\s*<img\b([^>]*?)src=(["'])([^"']+)\2([^>]*)>(?:\s*<figcaption>([\s\S]*?)<\/figcaption>)?\s*<\/figure>|<img\b([^>]*?)src=(["'])([^"']+)\7([^>]*)>/gi, (full, pre1, _q1, src1, post1, figCap, _pre2, _q2, src2) => {
        const rawSrc = String(src1 || src2 || '').trim().replace(/&amp;/g, '&');
        const matchedSrc = allowedImageMap.get(rawSrc.replace(/\/+$/, ''));
        if (!matchedSrc) return '';
        const altMatch = (full.match(/\balt=(["'])(.*?)\1/i) || [])[2] || '';
        const cleanAlt = escapeHtmlAttr(altMatch.trim());
        if (src1 !== undefined) {
            const capHtml = figCap && figCap.trim() ? `<figcaption>${figCap.trim()}</figcaption>` : '';
            return `<figure class="blog-inline-figure"><img src="${matchedSrc}" alt="${cleanAlt}" loading="lazy" referrerpolicy="no-referrer">${capHtml}</figure>`;
        }
        return `<figure class="blog-inline-figure"><img src="${matchedSrc}" alt="${cleanAlt}" loading="lazy" referrerpolicy="no-referrer"></figure>`;
    });

    return sanitized;
}

function injectInlineImagesIntoBlogHtml(html, inlineImageItems = [], { maxImages = 2, topic = '' } = {}) {
    const content = String(html || '').trim();
    if (!content || maxImages <= 0 || !Array.isArray(inlineImageItems) || !inlineImageItems.length) {
        return content;
    }

    const existingImgUrls = new Set(
        [...content.matchAll(/<img\b[^>]*src=(["'])([^"']+)\1/gi)].map((m) => String(m[2] || '').replace(/\/+$/, ''))
    );
    let remaining = maxImages - existingImgUrls.size;
    if (remaining <= 0) return content;

    const candidatesToInsert = inlineImageItems.filter((item) => {
        const u = String(item?.url || item || '').trim();
        return u && !existingImgUrls.has(u.replace(/\/+$/, ''));
    });
    if (!candidatesToInsert.length) return content;

    // Split right after section headings + their first paragraph, avoiding the final Sources section
    const sections = content.split(/(?=<h2\b)/i);
    if (sections.length <= 2) return content;

    const candidateIndices = [];
    for (let i = 1; i < sections.length; i++) {
        if (/Sources\s*(?:&amp;|&)?\s*Community\s*References/i.test(sections[i])) continue;
        candidateIndices.push(i);
    }
    if (!candidateIndices.length) return content;

    const step = Math.max(1, Math.floor(candidateIndices.length / Math.min(remaining, candidatesToInsert.length)));
    let imgCursor = 0;

    for (let idxPos = 0; idxPos < candidateIndices.length && remaining > 0 && imgCursor < candidatesToInsert.length; idxPos += step) {
        const secIdx = candidateIndices[idxPos];
        const secHtml = sections[secIdx];
        const h2TextMatch = secHtml.match(/<h2\b[^>]*>([\s\S]*?)<\/h2>/i);
        const rawHeading = h2TextMatch ? h2TextMatch[1].replace(/<[^>]+>/g, '').trim() : '';
        const imgEntry = candidatesToInsert[imgCursor++];
        const imgUrl = String(imgEntry?.url || imgEntry || '').trim();
        const captionBase = String(imgEntry?.label || rawHeading || topic || '').trim().slice(0, 88);
        const sourceHost = String(imgEntry?.sourceHost || '').trim();
        const caption = sourceHost && !captionBase.toLowerCase().includes(sourceHost.toLowerCase())
            ? `${captionBase} (Source: ${sourceHost})`
            : captionBase;
        const figureHtml = `<figure class="blog-inline-figure"><img src="${imgUrl}" alt="${escapeHtmlAttr(caption)}" loading="lazy" referrerpolicy="no-referrer">${caption ? `<figcaption>${escapeHtmlAttr(caption)}</figcaption>` : ''}</figure>`;

        const firstParaEnd = secHtml.search(/<\/p>/i);
        if (firstParaEnd !== -1) {
            sections[secIdx] = `${secHtml.slice(0, firstParaEnd + 4)}\n${figureHtml}\n${secHtml.slice(firstParaEnd + 4)}`;
        } else {
            const h2End = secHtml.search(/<\/h2>/i);
            sections[secIdx] = h2End !== -1
                ? `${secHtml.slice(0, h2End + 5)}\n${figureHtml}\n${secHtml.slice(h2End + 5)}`
                : `${secHtml}\n${figureHtml}`;
        }
        remaining--;
    }

    return sections.join('');
}

async function fetchFreshImagesForQuery(query, maxCount = 1, { subjectHint = '', excludeUrls = null, verifyVision = true } = {}) {
    const target = Math.max(1, Math.min(6, Number(maxCount) || 1));
    const cleanQuery = String(query || '').trim();
    if (!cleanQuery) return [];

    const candidates = [];
    const [serperImgs, wikiImgs] = await Promise.all([
        process.env.SERPER_API_KEY
            ? fetchSerperSearch(`${cleanQuery} editorial photography`, { type: 'images', num: 15 }).catch(() => null)
            : Promise.resolve(null),
        fetchWikimediaImageCandidates(cleanQuery, 12)
    ]);

    if (serperImgs && Array.isArray(serperImgs.images)) {
        serperImgs.images.forEach((img) => {
            if (img?.imageUrl) {
                candidates.push({
                    url: img.imageUrl,
                    imageWidth: Number(img.imageWidth || 0),
                    label: String(img.title || cleanQuery).trim()
                });
            }
        });
    }
    wikiImgs.forEach((u) => candidates.push({ url: u, label: cleanQuery }));

    return pickVerifiedRealImageUrls(candidates, target, {
        subjectHint: subjectHint || cleanQuery,
        verifyVision,
        excludeUrls
    });
}

async function researchTopicLiveForBlog({ topic = '', category = 'General', nichePrompt = '', neededImages = 3, excludeUrls = null } = {}) {
    const queryBase = String(topic || '').trim() || `${category} trends 2026 ${nichePrompt}`.slice(0, 120);
    const compareSubjects = extractComparisonSubjects(queryBase);
    const isComparison = isMultiComparisonTopic(queryBase, compareSubjects);
    const cleanImgEntity = extractCleanImageEntityQuery(queryBase) || queryBase;
    const isCampusTopic = /\b(?:college|colleges|university|universities|institute|institutes|campus|school|schools|academy|iit|nit|aiims|bpt|mbbs|btech|mba|pgdm|bba|bca)\b/i.test(`${queryBase} ${compareSubjects.join(' ')}`);
    const blocks = [];
    const providersUsed = [];
    const imageCandidates = [];
    const deepReadUrls = [];
    const sourceMap = new Map();
    const registerSource = (url, title) => {
        const cleanUrl = String(url || '').trim();
        if (!/^https?:\/\//i.test(cleanUrl)) return;
        const normKey = cleanUrl.replace(/\/+$/, '');
        if (!sourceMap.has(normKey)) {
            sourceMap.set(normKey, {
                url: cleanUrl,
                title: String(title || classifyResearchPlatform(cleanUrl)).trim().slice(0, 120),
                platform: classifyResearchPlatform(cleanUrl)
            });
        }
    };

    // 1. Serper.dev (Google Web + Reddit/Forums + Per-Subject Comparison + Clean Entity Images)
    if (process.env.SERPER_API_KEY) {
        try {
            const communityQuery = compareSubjects.length >= 2
                ? `${compareSubjects.join(' ')} review site:reddit.com OR site:quora.com OR site:shiksha.com OR site:collegedunia.com`
                : `${queryBase} review pros cons site:reddit.com OR site:shiksha.com OR site:collegedunia.com OR site:quora.com`;

            const subjectList = compareSubjects.slice(0, 4);
            const cleanImgSearchQuery = subjectList.length >= 2
                ? (isCampusTopic ? `${subjectList[0]} campus building official photo` : `${subjectList[0]} official photo`)
                : (isCampusTopic ? `${cleanImgEntity} campus official photo` : `${cleanImgEntity} official photo`);

            const [webRes, reviewRes, imgRes, subjectDataPairs] = await Promise.all([
                fetchSerperSearch(queryBase, { type: 'search', num: 6 }),
                fetchSerperSearch(communityQuery, { type: 'search', num: 6 }),
                neededImages > 0 ? fetchSerperSearch(cleanImgSearchQuery, { type: 'images', num: 15 }) : Promise.resolve(null),
                subjectList.length >= 2
                    ? Promise.all(subjectList.map((subj) => Promise.all([
                        fetchSerperSearch(`${subj} reviews fees pros cons`, { type: 'search', num: 3 }),
                        neededImages > 1
                            ? fetchSerperSearch(isCampusTopic ? `${subj} official campus photo` : `${subj} real photo`, { type: 'images', num: 6 })
                            : Promise.resolve(null)
                    ])))
                    : Promise.resolve([])
            ]);

            if (webRes) {
                providersUsed.push('Google Search (Serper)');
                if (webRes.answerBox?.snippet || webRes.answerBox?.answer) {
                    blocks.push(`DIRECT GOOGLE ANSWER:\n${webRes.answerBox.answer || webRes.answerBox.snippet}`);
                }
                if (webRes.knowledgeGraph?.description) {
                    blocks.push(`ENTITY INFO (${webRes.knowledgeGraph.title || queryBase}):\n${webRes.knowledgeGraph.description}`);
                }
                const organicLines = (webRes.organic || []).slice(0, 5).map((item, idx) => {
                    registerSource(item.link, item.title);
                    if (idx < 1 && item.link) deepReadUrls.push(item.link);
                    return `- [${classifyResearchPlatform(item.link)}] ${item.title} (${item.link}): ${item.snippet || ''}`;
                }).join('\n');
                if (organicLines) blocks.push(`TOP WEB RESULTS:\n${organicLines}`);
            }

            if (reviewRes && Array.isArray(reviewRes.organic) && reviewRes.organic.length) {
                providersUsed.push('Reddit & Forum Reviews');
                const reviewLines = reviewRes.organic.slice(0, 6).map((item, idx) => {
                    registerSource(item.link, item.title);
                    if (idx < 2 && item.link) deepReadUrls.unshift(item.link);
                    return `- [${classifyResearchPlatform(item.link)}] "${item.title}" (${item.link}): ${item.snippet || ''}`;
                }).join('\n');
                blocks.push(`COMMUNITY & USER DISCUSSIONS (Reddit / Shiksha / Collegedunia / Quora — cite contrasting viewpoints & real URLs):\n${reviewLines}`);
            }

            const pushSerperImgs = (imgs = [], defaultLabel = '') => {
                imgs.forEach((img) => {
                    if (img?.imageUrl) {
                        imageCandidates.push({
                            url: img.imageUrl,
                            imageWidth: Number(img.imageWidth || 0),
                            label: String(img.title || defaultLabel || '').trim()
                        });
                    }
                });
            };
            if (imgRes && Array.isArray(imgRes.images)) pushSerperImgs(imgRes.images, cleanImgEntity);

            if (Array.isArray(subjectDataPairs) && subjectDataPairs.length) {
                const perSubjBlocks = [];
                subjectDataPairs.forEach(([sWeb, sImg], idx) => {
                    const subjName = subjectList[idx];
                    if (sWeb && Array.isArray(sWeb.organic) && sWeb.organic.length) {
                        const sLines = sWeb.organic.slice(0, 3).map((item) => {
                            registerSource(item.link, item.title);
                            return `  - [${classifyResearchPlatform(item.link)}] ${item.title} (${item.link}): ${item.snippet || ''}`;
                        }).join('\n');
                        perSubjBlocks.push(`SUBJECT "${subjName}":\n${sLines}`);
                    }
                    if (sImg && Array.isArray(sImg.images)) pushSerperImgs(sImg.images, subjName);
                });
                if (perSubjBlocks.length) {
                    blocks.push(`MULTI-OPTION COMPARISON DATA:\n${perSubjBlocks.join('\n')}`);
                }
            }
        } catch (serperErr) {
            console.warn('⚠️ [AutoBlog Research] Serper failed:', serperErr.message);
        }
    }

    // 2. Tavily API (AI-ready search + Reddit + comparison pros/cons)
    if (process.env.TAVILY_API_KEY) {
        try {
            const tavilyQuery = compareSubjects.length >= 2
                ? `${compareSubjects.join(' vs ')} reddit reviews comparison pros cons`
                : `${queryBase} reddit reviews pros cons student user experience`;
            const tavilyData = await fetchTavilySearch(tavilyQuery);
            if (tavilyData) {
                providersUsed.push('Tavily Web & Reddit');
                if (tavilyData.answer) {
                    blocks.push(`TAVILY LIVE SUMMARY:\n${tavilyData.answer}`);
                }
                const tavilyLines = (tavilyData.results || []).slice(0, 6).map((r) => {
                    registerSource(r.url, r.title);
                    return `- [${classifyResearchPlatform(r.url)}] "${r.title}" (${r.url}): ${String(r.content || '').slice(0, 480)}`;
                }).join('\n');
                if (tavilyLines) blocks.push(`TAVILY DETAILED SOURCES:\n${tavilyLines}`);
                if (neededImages > 0 && Array.isArray(tavilyData.images)) {
                    tavilyData.images.forEach((img) => {
                        const imgUrl = typeof img === 'string' ? img : img?.url;
                        const imgDesc = typeof img === 'object' ? (img?.description || '') : '';
                        if (imgUrl) imageCandidates.push({ url: imgUrl, label: imgDesc || cleanImgEntity });
                    });
                }
            }
        } catch (tavilyErr) {
            console.warn('⚠️ [AutoBlog Research] Tavily failed:', tavilyErr.message);
        }
    }

    // 3. Always-On Zero-Key Fallbacks (Google News RSS + Wikimedia + Jina Deep Thread/Page Read)
    const uniqueDeepUrls = [...new Set(deepReadUrls)].slice(0, 3);
    const targetImgTotal = Math.max(0, Math.min(6, Number(neededImages || 0)));
    const combinedExcludeSet = new Set();
    if (excludeUrls) {
        for (const raw of excludeUrls) {
            const k = normalizeBlogMediaUrlKey(raw);
            if (k) combinedExcludeSet.add(k);
        }
    }

    const [newsItems, wikiImages, ...deepSnippets] = await Promise.all([
        fetchGoogleNewsRssItems(queryBase, 4),
        (neededImages > 0 && imageCandidates.length < Math.max(8, targetImgTotal * 4))
            ? fetchWikimediaImageCandidates(cleanImgEntity, 12)
            : Promise.resolve([]),
        ...uniqueDeepUrls.map(u => fetchPageSnippetViaJina(u))
    ]);

    if (newsItems.length) {
        providersUsed.push('Google News RSS');
        blocks.push(`RECENT NEWS HEADLINES:\n${newsItems.map(n => `- ${n.title} (${n.pubDate})`).join('\n')}`);
    }
    if (deepSnippets.some(Boolean)) {
        providersUsed.push('Jina Live Page Reader');
        deepSnippets.forEach((txt, i) => {
            if (!txt) return;
            const srcUrl = uniqueDeepUrls[i] || '';
            blocks.push(`EXCERPT FROM LIVE DISCUSSION/PAGE #${i + 1} (${classifyResearchPlatform(srcUrl)} - ${srcUrl}):\n${txt}`);
        });
    }
    wikiImages.forEach(u => imageCandidates.push({ url: u, label: cleanImgEntity }));

    const candidateLabelMap = new Map();
    imageCandidates.forEach((item) => {
        const u = String(typeof item === 'string' ? item : item?.url || '').trim();
        if (u && typeof item === 'object' && item?.label && !candidateLabelMap.has(u)) {
            candidateLabelMap.set(u, item.label);
        }
    });

    const verifiedSources = Array.from(sourceMap.values()).slice(0, 14);
    if (verifiedSources.length) {
        blocks.push(`VERIFIED REFERENCE LINKS (ONLY cite exact URLs from this list):\n${verifiedSources.map((s, idx) => `${idx + 1}. [${s.platform}] ${s.title} => ${s.url}`).join('\n')}`);
    }

    let verifiedImageUrls = targetImgTotal > 0
        ? await pickVerifiedRealImageUrls(imageCandidates, targetImgTotal, {
            subjectHint: cleanImgEntity,
            verifyVision: true,
            excludeUrls: combinedExcludeSet
        })
        : [];

    // Second-pass alternate query if primary results were already used in past blogs or rejected
    if (targetImgTotal > 0 && verifiedImageUrls.length < targetImgTotal) {
        verifiedImageUrls.forEach((u) => {
            const k = normalizeBlogMediaUrlKey(u);
            if (k) combinedExcludeSet.add(k);
        });
        const altQuery = cleanImgEntity && cleanImgEntity.toLowerCase() !== category.toLowerCase()
            ? `${cleanImgEntity} ${category}`
            : `${category} modern concept`;
        const extraUrls = await fetchFreshImagesForQuery(altQuery, targetImgTotal - verifiedImageUrls.length, {
            subjectHint: cleanImgEntity || category,
            excludeUrls: combinedExcludeSet,
            verifyVision: true
        });
        verifiedImageUrls = [...verifiedImageUrls, ...extraUrls];
    }
    const realImageUrl = verifiedImageUrls[0] || '';
    const inlineImages = verifiedImageUrls.slice(1).map((u, idx) => {
        let sourceHost = '';
        try { sourceHost = new URL(u).hostname.replace(/^www\./i, ''); } catch (_e) { }
        return {
            url: u,
            sourceHost,
            label: candidateLabelMap.get(u) || `${cleanImgEntity} photo #${idx + 1}`
        };
    });
    const researchSummary = blocks.join('\n\n').slice(0, 8200);

    return {
        researchSummary,
        realImageUrl,
        inlineImages,
        verifiedImageUrls,
        verifiedSources,
        isComparison,
        compareSubjects,
        researchProvider: providersUsed.length ? [...new Set(providersUsed)].join(' + ') : 'None (Offline AI knowledge)'
    };
}

async function generateAndVerifyBlogWithAI({
    topic = '',
    category = 'Digital Marketing',
    nichePrompt = '',
    notes = '',
    useLiveResearch = true,
    includeInlineImages = true,
    inlineImageCount = 2,
    blogLength = 'medium',
    customWords = 0,
    excludeImageUrls = [],
    onProgress = null,
    signal = null
} = {}) {
    throwIfBlogAiAborted(signal);
    const emitProgress = (payload) => {
        if (typeof onProgress === 'function') {
            try { onProgress(payload); } catch (_e) { }
        }
    };
    const providers = getAiBlogProviderPool();
    if (!providers.length) {
        throw new Error('No AI providers configured in environment variables');
    }

    emitProgress({
        percent: 8,
        stageIndex: 1,
        stageKey: 'research',
        stageStatus: 'active',
        title: useLiveResearch ? 'Live Web, Reddit & Clean Photo Research' : 'Preparing Topic & Deduplicating Past Images',
        detail: useLiveResearch ? 'Checking existing blogs for image deduplication & searching live sources...' : 'Checking existing blog titles & used images...'
    });

    const [existingBlogs, publishedInternalPool, usedImageUsage] = await Promise.all([
        Blog.find().sort({ date: -1 }).limit(40).select('title').lean(),
        Blog.find({ status: 'Published', slug: { $exists: true, $ne: '' } }).sort({ date: -1 }).limit(25).select('title slug category').lean(),
        collectUsedBlogImageUsage({ extraExcludeUrls: excludeImageUrls })
    ]);
    throwIfBlogAiAborted(signal);
    const existingTitlesArr = existingBlogs.map(b => b.title).filter(Boolean);
    const existingTitlesList = existingTitlesArr.slice(0, 30).join('\n- ');
    const internalSlugsSet = new Set(publishedInternalPool.map((b) => String(b.slug || '').trim().toLowerCase()).filter(Boolean));
    const internalLinksBlock = publishedInternalPool.length
        ? publishedInternalPool.slice(0, 15).map((b, idx) => `${idx + 1}. [${b.category || 'Blog'}] ${b.title} -> /blog/${b.slug}`).join('\n')
        : '';
    const { usedSet: usedImageSet } = usedImageUsage;

    const cleanTopic = String(topic || '').trim();
    const isAutoCategoryMode = isAutoBlogCategoryValue(category);
    const targetCategory = isAutoCategoryMode ? '' : normalizeBlogCategoryChoice(category, 'Digital Marketing');
    const niche = String(nichePrompt || '').trim() || 'Digital Marketing, SEO, Social Media Growth, Web Development, and Online Business Tips';
    const lengthSpec = resolveBlogLengthSpec(blogLength, customWords);
    const parsedInlineCount = Number(inlineImageCount);
    const inlineImageBudget = includeInlineImages === false
        ? 0
        : (Number.isFinite(parsedInlineCount) ? Math.max(0, Math.min(5, Math.round(parsedInlineCount))) : 2);

    const pipelineStartedAt = Date.now();
    const executionSteps = [];

    const stage0StartedAt = Date.now();
    const research = useLiveResearch
        ? await researchTopicLiveForBlog({
            topic: cleanTopic,
            category: targetCategory || 'General',
            nichePrompt: niche,
            neededImages: 1 + inlineImageBudget,
            excludeUrls: usedImageSet
        })
        : { researchSummary: '', realImageUrl: '', inlineImages: [], verifiedImageUrls: [], verifiedSources: [], isComparison: false, compareSubjects: [], researchProvider: 'Disabled' };
    throwIfBlogAiAborted(signal);
    const stage0DurationMs = Date.now() - stage0StartedAt;

    emitProgress({
        percent: 28,
        stageIndex: 1,
        stageKey: 'research',
        stageStatus: useLiveResearch ? 'done' : 'skipped',
        title: useLiveResearch ? 'Research & Image Guard Complete' : 'Live Research Skipped',
        detail: useLiveResearch
            ? `${research.researchProvider || 'Sources'} • ${(research.verifiedSources || []).length} refs • ${research.realImageUrl ? 'Clean cover found' : 'Fallback cover ready'} • ${(research.inlineImages || []).length}/${inlineImageBudget} inline photos`
            : 'Using AI knowledge directly without live web search.'
    });

    executionSteps.push({
        stage: 'Stage 0: Live Research & Clean Photos',
        actor: research.researchProvider || 'Disabled',
        status: useLiveResearch ? 'success' : 'skipped',
        durationMs: stage0DurationMs,
        summary: useLiveResearch
            ? `Sources: ${research.researchProvider || 'None'} | Refs: ${(research.verifiedSources || []).length} | Cover: ${research.realImageUrl ? 'Found' : 'Fallback Needed'} | Inline Photos: ${(research.inlineImages || []).length}/${inlineImageBudget}`
            : 'Live Web/Reddit research was turned off for this run.',
        responsePreview: useLiveResearch
            ? [
                research.realImageUrl ? `Cover Candidate: ${research.realImageUrl}` : 'Cover Candidate: None (will use unused category cover pool)',
                ...(research.inlineImages || []).map((img, i) => `Inline #${i + 1}: ${img.url}`),
                ...(research.verifiedSources || []).slice(0, 6).map((s, i) => `Ref #${i + 1} [${s.platform}]: ${s.title} -> ${s.url}`)
            ].join('\n').slice(0, 1600)
            : 'Skipped'
    });

    const verifiedSourcesList = Array.isArray(research.verifiedSources) ? research.verifiedSources : [];
    const verifiedLinksBlock = verifiedSourcesList.length
        ? verifiedSourcesList.map((s, idx) => `${idx + 1}. [${s.platform}] ${s.title} -> ${s.url}`).join('\n')
        : '';
    const inlineImagesList = (inlineImageBudget > 0 && Array.isArray(research.inlineImages))
        ? research.inlineImages.slice(0, inlineImageBudget)
        : [];
    const inlineImagesBlock = inlineImagesList.length
        ? inlineImagesList.map((img, idx) => `${idx + 1}. "${img.label}"${img.sourceHost ? ` (Source: ${img.sourceHost})` : ''} -> ${img.url}`).join('\n')
        : '';
    // Only allow verified inline images inside the article body so the cover image never repeats inline
    const allowedMediaUrls = inlineImagesList.map(i => i.url).filter(Boolean);
    const comparisonSubjectsText = research.compareSubjects?.length >= 2
        ? research.compareSubjects.map((s, i) => `Option ${i + 1}: ${s}`).join(', ')
        : '';

    if (research.researchProvider && research.researchProvider !== 'None (Offline AI knowledge)') {
        console.log(`🌐 [AutoBlog Stage 0 - Research] Sources: ${research.researchProvider}${research.realImageUrl ? ' | Clean cover found' : ''} | ${inlineImagesList.length}/${inlineImageBudget} clean inline photos | ${verifiedSourcesList.length} ref URLs`);
    }

    const writerPrompt = `You are a senior editorial blog writer. Write a complete, original, deeply analytical SEO blog article grounded in real facts, authentic community feedback, and balanced multi-side reasoning.

${cleanTopic
    ? `Required Topic: "${cleanTopic}"`
    : `Topic Selection: Invent a fresh, practical, trending topic aligned with category "${targetCategory || 'General'}" and niche "${niche}".`}
${notes ? `Additional Instructions / Keywords: ${notes}` : ''}
Target Category: ${targetCategory || 'Auto-detect best 1–3 word Title-Case category for this topic'}
Target Length: ${lengthSpec.minWords}-${lengthSpec.maxWords} words (${lengthSpec.label}) — ${lengthSpec.structureHint}
${research.isComparison ? `Comparison Focus: Contrast ${comparisonSubjectsText || 'all options covered by this topic'} objectively.\nMANDATORY COMPARISON TABLE & VERDICT:\n- Include a clean HTML comparison table wrapped as <div class="blog-table-wrap"><table class="blog-comparison-table"><thead><tr><th>Criteria</th>...columns for EVERY option...</tr></thead><tbody>...</tbody></table></div> near the top/middle comparing ALL items across 5-7 key criteria (Strengths, Weaknesses/Complaints on Reddit & Forums, Affordability/Fees if verified, Practical/Hands-on Value, Best Suited For).\n- If an exact fee or metric is not verified in the research, write "Check official site" or "Not specified in public reviews" instead of guessing.\n- Follow the table with a concise "Quick Verdict: Who Should Pick Which?" section.` : ''}
${existingTitlesList ? `Avoid duplicating these recent titles (do NOT write on the exact same topic angle):\n- ${existingTitlesList}` : ''}
${internalLinksBlock ? `\nINTERNAL SITE BLOGS FOR NATURAL INTERLINKING (Pick 2-3 relevant ones and link naturally inside paragraphs using exact relative URLs like <a href="/blog/exact-slug">anchor text</a>):\n${internalLinksBlock}` : ''}

${research.researchSummary ? `=== LIVE INTERNET, COMMUNITY DISCUSSIONS & NEWS RESEARCH ===\n${research.researchSummary}\n=== END LIVE RESEARCH ===\nCRITICAL WRITING & CITATION RULES FOR REAL REVIEWS / "VS" COMPARISONS:\n- Ground claims in concrete details and real sentiment from the live research above instead of generic fluff.\n- Explicitly attribute contrasting real-user perspectives naturally with inline reference links, e.g.: "In a <a href="EXACT_URL_FROM_VERIFIED_LIST" target="_blank" rel="noopener nofollow">Reddit discussion</a>, one user noted ..., whereas another commenter pointed out ... — taking both views into account, we can conclude that..." or "Student reviews on Shiksha/Collegedunia highlight ..., while another group warns about ...".\n- Use <blockquote> for 1-2 standout takeaways summarizing real community consensus or contrasting viewpoints.\n- ${verifiedLinksBlock ? 'Add a concise <h3>Sources &amp; Community References</h3><ul><li>...</li></ul> section at the end linking 3-5 exact URLs from VERIFIED REFERENCE LINKS above.' : ''}` : ''}
${inlineImagesBlock ? `\nVERIFIED INLINE IMAGES (UP TO ${inlineImageBudget} CLEAN PHOTOS — ONLY USE THESE EXACT URLS):\n${inlineImagesBlock}\nPlace up to ${inlineImagesList.length} relevant <figure class="blog-inline-figure"><img src="EXACT_IMAGE_URL" alt="descriptive alt text" loading="lazy" referrerpolicy="no-referrer"><figcaption>Concise caption with source domain</figcaption></figure> inside matching <h2> sections. NEVER invent image URLs.` : '\nDO NOT insert <img> or <figure> tags inside the article body.'}

Requirements:
1. Write ${lengthSpec.minWords}-${lengthSpec.maxWords} words of clear, actionable, human-sounding content matching the requested length (${lengthSpec.label}).
2. Format "content" as clean semantic HTML using ONLY <h2>, <h3>, <p>, <ul>, <ol>, <li>, <strong>, <em>, <blockquote>, <a>, <div class="blog-table-wrap">, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <figure>, <figcaption>, <img>. Do NOT include <h1>, <html>, <body>, <script>, or markdown asterisks (**).
3. STRICT ANTI-HALLUCINATION: Do NOT invent fake Reddit usernames (never fabricate u/handles not explicitly shown in research), fake quotes, fake fees, or fake URLs. Only cite exact https:// URLs that appear verbatim in VERIFIED REFERENCE LINKS above.
4. Keep "metaTitle" <= 60 characters and "metaDesc" <= 155 characters.
5. "category" ${targetCategory
    ? `should be "${targetCategory}" unless the topic clearly demands a more accurate 1–3 word Title-Case category (e.g. Digital Marketing, Web Development, Instagram Growth, Business Tips, Tech News, College News, Education, Career Tips, General).`
    : 'must be a clean, concise 1–3 word Title-Case category that accurately fits the topic (e.g. College News, Education, Career Tips, Tech News, Digital Marketing, Web Development, Instagram Growth, Business Tips, General).'}

Return ONLY valid JSON (no extra commentary) in this exact shape:
{
  "title": "Engaging SEO Blog Title",
  "category": "${targetCategory || 'Concise 1-3 word Title-Case Category'}",
  "tags": "tag1, tag2, tag3, tag4",
  "metaTitle": "Concise SEO Meta Title",
  "metaDesc": "Compelling meta description under 155 characters.",
  "socialCaption": "Punchy 2-3 line LinkedIn/Instagram share caption with 3 hashtags",
  "cta": {
    "badge": "Short 2-4 word badge with emoji matching this exact topic (e.g. 🎓 Exam & Campus Alerts, 📱 Instagram Growth, 💻 Web Engineering)",
    "heading": "Helpful topic-matched CTA headline for readers of this article (max 75 chars)",
    "body": "One concise 12-22 word sentence explaining what value the reader gets next",
    "btnLabel": "Action button label with arrow (e.g. Explore College Updates →)",
    "btnHref": "/blog?category=... (or /vibesmm for Instagram/social, /services for web/tech agency, /contact for SEO/marketing)"
  },
  "content": "<h2>Introduction</h2><p>...</p>"
}`;

    let writerDraft = null;
    let writerProvider = null;
    let lastWriterError = '';

    for (let pIdx = 0; pIdx < providers.length; pIdx++) {
        const provider = providers[pIdx];
        throwIfBlogAiAborted(signal);
        const t0 = Date.now();
        emitProgress({
            percent: Math.min(55, 34 + pIdx * 5),
            stageIndex: 2,
            stageKey: 'writer',
            stageStatus: 'active',
            title: `Writer AI Drafting (${provider.name})`,
            detail: `Generating ${lengthSpec.label} article via ${provider.name}...`
        });
        try {
            console.log(`✍️ [AutoBlog Stage 1 - Writer] Trying ${provider.name} (${lengthSpec.label})...`);
            const raw = await callSingleBlogAiProvider(provider, writerPrompt, { temperature: 0.75, maxTokens: lengthSpec.maxTokens, timeoutMs: lengthSpec.timeoutMs, signal });
            const parsed = parseBlogAiJson(raw);
            if (parsed && String(parsed.title || '').trim() && String(parsed.content || '').trim().length >= 100) {
                writerDraft = parsed;
                writerProvider = provider;
                const writerWords = countHtmlWords(parsed.content);
                executionSteps.push({
                    stage: 'Stage 1: Writer AI',
                    actor: provider.name,
                    status: 'success',
                    durationMs: Date.now() - t0,
                    summary: `Drafted "${String(parsed.title).trim()}" (${writerWords} words, Category: ${parsed.category || targetCategory})`,
                    responsePreview: JSON.stringify({
                        title: parsed.title,
                        category: parsed.category,
                        tags: parsed.tags,
                        metaTitle: parsed.metaTitle,
                        metaDesc: parsed.metaDesc,
                        wordCount: writerWords,
                        contentExcerpt: String(parsed.content || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 900)
                    }, null, 2).slice(0, 1800)
                });
                emitProgress({
                    percent: 60,
                    stageIndex: 2,
                    stageKey: 'writer',
                    stageStatus: 'done',
                    title: `Draft Written by ${provider.name}`,
                    detail: `"${String(parsed.title).trim()}" (${writerWords} words)`
                });
                console.log(`✅ [AutoBlog Stage 1] Drafted via ${provider.name}: "${parsed.title}"`);
                break;
            }
            throw new Error('Incomplete draft fields returned');
        } catch (err) {
            if (err?.code === 'ABORTED_BY_USER' || signal?.aborted) throw err;
            lastWriterError = `${provider.name}: ${err.message}`;
            executionSteps.push({
                stage: 'Stage 1: Writer AI Attempt',
                actor: provider.name,
                status: 'failed',
                durationMs: Date.now() - t0,
                summary: 'Writer AI attempt failed — trying next provider.',
                responsePreview: String(err.message || 'Unknown writer error').slice(0, 800)
            });
            emitProgress({
                percent: Math.min(56, 36 + pIdx * 5),
                stageIndex: 2,
                stageKey: 'writer',
                stageStatus: 'active',
                title: 'Switching Writer AI Provider...',
                detail: `${provider.name} failed (${String(err.message).slice(0, 60)}); trying next AI...`
            });
            console.warn(`⚠️ [AutoBlog Stage 1] ${provider.name} failed:`, err.message);
        }
    }

    if (!writerDraft || !writerProvider) {
        const failErr = new Error(`All Writer AI providers failed (${lastWriterError})`);
        failErr.executionSteps = executionSteps;
        failErr.durationMs = Date.now() - pipelineStartedAt;
        throw failErr;
    }

    const verifierCandidates = [
        ...providers.filter(p => p.family !== writerProvider.family),
        ...providers.filter(p => p.model !== writerProvider.model && p.family === writerProvider.family)
    ];

    const verifierPrompt = `You are a strict Chief Editor & Fact-Checker AI reviewing a blog draft written by another AI.
Your job:
1. Verify accuracy against the live research below (if provided), remove vague filler, robotic phrasing, or unsupported/fabricated claims (including any invented Reddit usernames or made-up quotes).
2. Fix any leftover markdown (**bold**, ## headings, markdown | tables) into proper semantic HTML (<strong>, <h2>, <h3>, <p>, <ul>, <li>, <blockquote>, <a>, <div class="blog-table-wrap"><table><thead><tbody><tr><th><td>, <figure>, <figcaption>, <img>).
3. For reviews or comparisons (2+ items): ensure there is a clean, factual <div class="blog-table-wrap"><table class="blog-comparison-table">...</table></div> comparing every option accurately, strengthen balanced multi-side Reddit/forum perspectives, and strip any unverified URLs from <a> or <img> tags.
4. Keep the article faithful to the topic "${cleanTopic || writerDraft.title}" and preserve the requested target length of ${lengthSpec.minWords}-${lengthSpec.maxWords} words (${lengthSpec.label}) without compressing detailed sections short.
5. Ensure valid SEO lengths (metaTitle <= 60 chars, metaDesc <= 155 chars).

${research.researchSummary ? `LIVE RESEARCH REFERENCE:\n${research.researchSummary.slice(0, 3500)}\n` : ''}
${verifiedLinksBlock ? `VERIFIED REFERENCE LINKS (ONLY EXTERNAL URLS ALLOWED IN <a> TAGS):\n${verifiedLinksBlock}\n` : ''}
${internalLinksBlock ? `VERIFIED INTERNAL SITE BLOGS (ONLY INTERNAL /blog/ SLUGS ALLOWED IN <a> TAGS):\n${internalLinksBlock}\n` : ''}
${inlineImagesBlock ? `VERIFIED INLINE IMAGES (ONLY URLS ALLOWED IN <img> TAGS):\n${inlineImagesBlock}\n` : ''}
Draft JSON to verify & polish:
${JSON.stringify({
    title: writerDraft.title,
    category: writerDraft.category,
    tags: writerDraft.tags,
    metaTitle: writerDraft.metaTitle,
    metaDesc: writerDraft.metaDesc,
    socialCaption: writerDraft.socialCaption || '',
    cta: writerDraft.cta || null,
    content: writerDraft.content
})}

Return ONLY valid JSON in this exact shape:
{
  "title": "Verified & polished title",
  "category": "Clean 1-3 word Title-Case category fitting the topic (keep '${targetCategory || writerDraft.category || 'General'}' if accurate)",
  "tags": "comma, separated, tags",
  "metaTitle": "SEO title <= 60 chars",
  "metaDesc": "SEO description <= 155 chars",
  "socialCaption": "Refined 2-3 line social share caption with hashtags",
  "cta": {
    "badge": "Short topic-matched badge",
    "heading": "Polished CTA headline matching the topic",
    "body": "1 concise sentence for this article's reader",
    "btnLabel": "Action label →",
    "btnHref": "/blog?category=... (or /vibesmm, /services, /contact, /packages where relevant)"
  },
  "content": "<h2>...</h2><p>...</p>",
  "verificationNotes": "Brief 1-sentence summary of checks & improvements made"
}`;

    const resolvedCategoryFallback = targetCategory || inferBestCategoryForTopic(cleanTopic || writerDraft.title, ['Digital Marketing', 'Web Development', 'Instagram Growth', 'Business Tips', 'Tech News', 'College News', 'Education', 'Career Tips', 'General'], 'General');
    const finalCatResolved = normalizeBlogCategoryChoice(writerDraft.category, resolvedCategoryFallback);
    const writerCta = extractNormalizedBlogCta(writerDraft.cta, finalCatResolved);
    let finalArticle = {
        title: String(writerDraft.title).trim(),
        category: finalCatResolved,
        tags: String(writerDraft.tags || '').trim(),
        metaTitle: String(writerDraft.metaTitle || writerDraft.title).trim().slice(0, 60),
        metaDesc: String(writerDraft.metaDesc || '').trim().slice(0, 160),
        socialCaption: String(writerDraft.socialCaption || '').trim(),
        ...writerCta,
        content: String(writerDraft.content).trim()
    };
    let verifierName = 'Self-Verified (Single Provider Fallback)';
    let verificationNotes = 'Draft validated structurally; alternate AI verifier was unavailable.';

    let verifierUsed = false;
    for (let vIdx = 0; vIdx < verifierCandidates.length; vIdx++) {
        const vProvider = verifierCandidates[vIdx];
        throwIfBlogAiAborted(signal);
        const t0 = Date.now();
        emitProgress({
            percent: Math.min(82, 66 + vIdx * 4),
            stageIndex: 3,
            stageKey: 'verifier',
            stageStatus: 'active',
            title: `Cross-AI Verification (${vProvider.name})`,
            detail: `Fact-checking, cleaning HTML & optimizing SEO via ${vProvider.name}...`
        });
        try {
            console.log(`🔍 [AutoBlog Stage 2 - Verifier] Reviewing via ${vProvider.name}...`);
            const raw = await callSingleBlogAiProvider(vProvider, verifierPrompt, { temperature: 0.4, maxTokens: Math.min(8192, lengthSpec.maxTokens + 400), timeoutMs: lengthSpec.timeoutMs, signal });
            const verified = parseBlogAiJson(raw);
            if (verified && String(verified.title || '').trim() && String(verified.content || '').trim().length >= 100) {
                const verifiedCat = normalizeBlogCategoryChoice(verified.category, finalArticle.category);
                const verifiedCta = extractNormalizedBlogCta(verified.cta || {
                    badge: finalArticle.ctaBadge,
                    heading: finalArticle.ctaHeading,
                    body: finalArticle.ctaBody,
                    btnLabel: finalArticle.ctaBtnLabel,
                    btnHref: finalArticle.ctaBtnHref
                }, verifiedCat);
                finalArticle = {
                    title: String(verified.title).trim(),
                    category: verifiedCat,
                    tags: String(verified.tags || finalArticle.tags).trim(),
                    metaTitle: String(verified.metaTitle || verified.title).trim().slice(0, 60),
                    metaDesc: String(verified.metaDesc || finalArticle.metaDesc).trim().slice(0, 160),
                    socialCaption: String(verified.socialCaption || finalArticle.socialCaption || '').trim(),
                    ...verifiedCta,
                    content: String(verified.content).trim()
                };
                verifierName = vProvider.name;
                verificationNotes = String(verified.verificationNotes || 'Cross-verified and refined for clarity, HTML cleanliness, and SEO.').trim();
                const verifiedWords = countHtmlWords(finalArticle.content);
                verifierUsed = true;
                executionSteps.push({
                    stage: 'Stage 2: Verifier AI',
                    actor: vProvider.name,
                    status: 'success',
                    durationMs: Date.now() - t0,
                    summary: verificationNotes,
                    responsePreview: JSON.stringify({
                        title: finalArticle.title,
                        category: finalArticle.category,
                        metaTitle: finalArticle.metaTitle,
                        metaDesc: finalArticle.metaDesc,
                        verificationNotes,
                        wordCount: verifiedWords,
                        contentExcerpt: finalArticle.content.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 900)
                    }, null, 2).slice(0, 1800)
                });
                emitProgress({
                    percent: 86,
                    stageIndex: 3,
                    stageKey: 'verifier',
                    stageStatus: 'done',
                    title: `Verified by ${vProvider.name}`,
                    detail: verificationNotes
                });
                console.log(`✅ [AutoBlog Stage 2] Verified via ${vProvider.name}`);
                break;
            }
            throw new Error('Incomplete verified payload returned');
        } catch (err) {
            if (err?.code === 'ABORTED_BY_USER' || signal?.aborted) throw err;
            executionSteps.push({
                stage: 'Stage 2: Verifier AI Attempt',
                actor: vProvider.name,
                status: 'failed',
                durationMs: Date.now() - t0,
                summary: 'Verifier AI attempt failed — trying next alternate model.',
                responsePreview: String(err.message || 'Unknown verifier error').slice(0, 800)
            });
            console.warn(`⚠️ [AutoBlog Stage 2] ${vProvider.name} failed:`, err.message);
        }
    }

    if (!verifierUsed) {
        executionSteps.push({
            stage: 'Stage 2: Verifier AI',
            actor: verifierName,
            status: 'fallback',
            durationMs: 0,
            summary: verificationNotes,
            responsePreview: 'No alternate verifier AI succeeded; kept Writer AI draft with structural sanitization.'
        });
        emitProgress({
            percent: 86,
            stageIndex: 3,
            stageKey: 'verifier',
            stageStatus: 'done',
            title: 'Structural Verification Applied',
            detail: verificationNotes
        });
    }

    throwIfBlogAiAborted(signal);
    emitProgress({
        percent: 92,
        stageIndex: 4,
        stageKey: 'publish',
        stageStatus: 'active',
        title: 'Sanitizing Links, Cover Guard & Saving',
        detail: 'Enforcing verified media links, picking unique cover image & saving...'
    });

    finalArticle.content = sanitizeAndEnforceVerifiedLinks(finalArticle.content, verifiedSourcesList, allowedMediaUrls, internalSlugsSet);
    if (inlineImageBudget > 0 && inlineImagesList.length) {
        finalArticle.content = injectInlineImagesIntoBlogHtml(finalArticle.content, inlineImagesList, {
            maxImages: inlineImageBudget,
            topic: cleanTopic || finalArticle.title
        });
    }
    let selectedCoverUrl = research.realImageUrl || '';
    if (!selectedCoverUrl && useLiveResearch) {
        const coverExcludeSet = new Set(usedImageSet);
        inlineImagesList.forEach((i) => {
            const k = normalizeBlogMediaUrlKey(i?.url);
            if (k) coverExcludeSet.add(k);
        });
        const titleEntity = extractCleanImageEntityQuery(finalArticle.title) || finalArticle.title;
        const freshCovers = await fetchFreshImagesForQuery(titleEntity, 1, {
            subjectHint: titleEntity,
            excludeUrls: coverExcludeSet,
            verifyVision: true
        });
        if (freshCovers[0]) selectedCoverUrl = freshCovers[0];
    }

    rememberRecentAiBlogImages([selectedCoverUrl, ...inlineImagesList.map(i => i.url)]);

    const inlineImageCountFound = (finalArticle.content.match(/<img\b/gi) || []).length;
    const wordCount = countHtmlWords(finalArticle.content);
    const totalDurationMs = Date.now() - pipelineStartedAt;
    return {
        article: finalArticle,
        realImageUrl: selectedCoverUrl,
        usedImageUsage,
        aiMeta: {
            topic: cleanTopic || finalArticle.title,
            writerModel: writerProvider.name,
            verifierModel: verifierName,
            verificationNotes,
            researchProvider: research.researchProvider || 'None',
            lengthLabel: lengthSpec.label,
            wordCount,
            referenceCount: verifiedSourcesList.length,
            inlineImageCount: inlineImageCountFound,
            isComparison: Boolean(research.isComparison),
            durationMs: totalDurationMs,
            executionSteps
        }
    };
}

async function createBlogFromAiPipeline({
    topic = '',
    category = 'Digital Marketing',
    status = 'Published',
    image = '',
    nichePrompt = '',
    notes = '',
    source = 'manual',
    autoPublish = true,
    useLiveResearch = true,
    includeInlineImages = true,
    inlineImageCount = 2,
    blogLength = 'medium',
    customWords = 0,
    mirrorImages = true,
    whatsappAlertsEnabled = false,
    whatsappAlertNumber = '',
    onProgress = null,
    signal = null
} = {}) {
    throwIfBlogAiAborted(signal);
    const customImageUrl = String(image || '').trim() ? await resolveBlogImageUrl(image) : '';
    const { article, realImageUrl, usedImageUsage, aiMeta } = await generateAndVerifyBlogWithAI({
        topic,
        category,
        nichePrompt,
        notes,
        useLiveResearch,
        includeInlineImages,
        inlineImageCount,
        blogLength,
        customWords,
        excludeImageUrls: customImageUrl ? [customImageUrl] : [],
        onProgress,
        signal
    });
    throwIfBlogAiAborted(signal);
    const slug = await resolveUniqueBlogSlug('', article.title);
    let resolvedImage = customImageUrl
        || realImageUrl
        || pickUnusedFallbackCover(article.category, usedImageUsage?.usedSet, usedImageUsage?.usageCounts);

    let mirroredCover = false;
    let mirroredInlineCount = 0;
    if (mirrorImages && canMirrorExternalBlogImages()) {
        if (typeof onProgress === 'function') {
            try {
                onProgress({
                    percent: 95,
                    stageIndex: 4,
                    stageKey: 'publish',
                    stageStatus: 'active',
                    title: 'Mirroring Images to Permanent CDN',
                    detail: 'Backing up cover & inline photos to Cloudinary/ImgBB...'
                });
            } catch (_e) { }
        }
        const [hostedCover, inlineMirrorRes] = await Promise.all([
            resolvedImage ? mirrorExternalImageToCloudOrImgBB(resolvedImage, slug || 'blog-cover') : Promise.resolve(''),
            mirrorInlineBlogImages(article.content, slug || 'blog')
        ]);
        if (hostedCover && hostedCover !== resolvedImage) {
            resolvedImage = hostedCover;
            mirroredCover = true;
        }
        if (inlineMirrorRes?.html && inlineMirrorRes.mirroredCount > 0) {
            article.content = inlineMirrorRes.html;
            mirroredInlineCount = inlineMirrorRes.mirroredCount;
        }
    }

    if (resolvedImage) rememberRecentAiBlogImages([resolvedImage]);
    throwIfBlogAiAborted(signal);

    const finalSocialCaption = String(article.socialCaption || '').trim() || buildFallbackSocialCaption({
        title: article.title,
        category: article.category,
        slug,
        tags: article.tags,
        metaDesc: article.metaDesc
    });
    const cleanStatus = status === 'Draft' ? 'Draft' : 'Published';
    const coverOrigin = customImageUrl
        ? 'Custom Cover URL'
        : (mirroredCover ? 'Live Research + Mirrored CDN' : (realImageUrl ? 'Live Research + Vision Guard' : 'Category Unused Cover Pool'));
    const executionSteps = Array.isArray(aiMeta.executionSteps) ? [...aiMeta.executionSteps] : [];
    executionSteps.push({
        stage: 'Stage 3: Cover, Mirror & Output',
        actor: 'VibeSphere Blog Pipeline',
        status: 'success',
        durationMs: 0,
        summary: `${autoPublish ? `Saved as ${cleanStatus}` : 'Loaded into Write Blog Editor'} | Cover: ${coverOrigin} | Inline Mirrored: ${mirroredInlineCount} | Words: ${aiMeta.wordCount || 0}`,
        responsePreview: `Final Title: ${article.title}\nSlug: /blog/${slug}\nCategory: ${article.category}\nCover Image (${coverOrigin}): ${resolvedImage || 'None'}\n\nSocial Caption:\n${finalSocialCaption}`
    });
    aiMeta.executionSteps = executionSteps;
    aiMeta.socialCaption = finalSocialCaption;
    aiMeta.mirroredCover = mirroredCover;
    aiMeta.mirroredInlineCount = mirroredInlineCount;

    if (!autoPublish) {
        await AutoBlogConfig.findOneAndUpdate(
            {},
            {
                $push: {
                    history: {
                        $each: [{
                            topic: aiMeta.topic,
                            title: article.title,
                            slug: '',
                            blogId: '',
                            category: article.category,
                            image: resolvedImage,
                            inlineImageCount: Number(aiMeta.inlineImageCount || 0),
                            status: 'Editor Draft',
                            outcome: 'success',
                            errorMessage: '',
                            source,
                            writerModel: aiMeta.writerModel,
                            verifierModel: aiMeta.verifierModel,
                            verificationNotes: aiMeta.verificationNotes,
                            researchProvider: aiMeta.researchProvider,
                            lengthLabel: aiMeta.lengthLabel,
                            wordCount: aiMeta.wordCount,
                            socialCaption: finalSocialCaption,
                            durationMs: Number(aiMeta.durationMs || 0),
                            executionSteps: executionSteps.slice(0, 15),
                            createdAt: new Date()
                        }],
                        $position: 0,
                        $slice: 50
                    }
                }
            },
            { upsert: true }
        ).catch(() => {});

        return {
            published: false,
            draft: { ...article, slug, image: resolvedImage, status: cleanStatus, socialCaption: finalSocialCaption },
            aiMeta
        };
    }

    const newBlog = new Blog({
        title: article.title,
        image: resolvedImage,
        content: article.content,
        slug,
        category: article.category,
        status: cleanStatus,
        tags: article.tags,
        metaTitle: article.metaTitle,
        metaDesc: article.metaDesc,
        aiGenerated: true,
        socialCaption: finalSocialCaption,
        ctaMode: article.ctaMode || 'auto',
        ctaBadge: article.ctaBadge || '',
        ctaHeading: article.ctaHeading || '',
        ctaBody: article.ctaBody || '',
        ctaBtnLabel: article.ctaBtnLabel || '',
        ctaBtnHref: article.ctaBtnHref || '',
        ctaShowWa: article.ctaShowWa !== false
    });
    await newBlog.save();

    await AutoBlogConfig.findOneAndUpdate(
        {},
        {
            $set: {
                lastRunAt: new Date(),
                lastStatus: `Success (${source}): ${newBlog.title}`,
                lastError: ''
            },
            $push: {
                history: {
                    $each: [{
                        topic: aiMeta.topic,
                        title: newBlog.title,
                        slug: newBlog.slug,
                        blogId: String(newBlog._id),
                        category: newBlog.category,
                        image: newBlog.image,
                        inlineImageCount: Number(aiMeta.inlineImageCount || 0),
                        status: newBlog.status,
                        outcome: 'success',
                        errorMessage: '',
                        source,
                        writerModel: aiMeta.writerModel,
                        verifierModel: aiMeta.verifierModel,
                        verificationNotes: aiMeta.verificationNotes,
                        researchProvider: aiMeta.researchProvider,
                        lengthLabel: aiMeta.lengthLabel,
                        wordCount: aiMeta.wordCount,
                        socialCaption: finalSocialCaption,
                        durationMs: Number(aiMeta.durationMs || 0),
                        executionSteps: executionSteps.slice(0, 15),
                        createdAt: new Date()
                    }],
                    $position: 0,
                    $slice: 50
                }
            }
        },
        { upsert: true }
    );

    if (whatsappAlertsEnabled) {
        sendAutoBlogWhatsAppAlert({
            title: newBlog.title,
            slug: newBlog.slug,
            category: newBlog.category,
            status: newBlog.status,
            socialCaption: finalSocialCaption,
            source,
            targetNumber: whatsappAlertNumber
        }).catch(() => {});
    }

    if (cleanStatus === 'Published') {
        const siteBase = String(process.env.PUBLIC_SITE_URL || 'https://vibespheremedia.in').replace(/\/+$/, '');
        pingIndexNowForUrls([`${siteBase}/blog/${encodeURIComponent(newBlog.slug)}`, `${siteBase}/blog`, `${siteBase}/sitemap.xml`], siteBase).catch(() => {});
    }

    return { published: true, blog: newBlog, aiMeta };
}

async function recordAutoBlogFailure({ topic = '', source = 'scheduled', category = '', errorMessage = 'Unknown error', executionSteps = [], durationMs = 0 } = {}) {
    const cleanErr = String(errorMessage || 'Unknown error').slice(0, 300);
    await AutoBlogConfig.findOneAndUpdate(
        {},
        {
            $set: {
                lastRunAt: new Date(),
                lastStatus: `Failed (${source}): ${cleanErr.slice(0, 120)}`,
                lastError: cleanErr
            },
            $push: {
                history: {
                    $each: [{
                        topic: String(topic || '').trim() || 'Auto-selected Topic',
                        title: String(topic || '').trim() || 'Scheduled AI Blog Run',
                        slug: '',
                        blogId: '',
                        category: String(category || '').trim(),
                        image: '',
                        inlineImageCount: 0,
                        status: 'Failed',
                        outcome: 'failed',
                        errorMessage: cleanErr,
                        source,
                        writerModel: '',
                        verifierModel: '',
                        verificationNotes: '',
                        researchProvider: '',
                        lengthLabel: '',
                        wordCount: 0,
                        durationMs: Number(durationMs || 0),
                        executionSteps: Array.isArray(executionSteps) ? executionSteps.slice(0, 15) : [],
                        createdAt: new Date()
                    }],
                    $position: 0,
                    $slice: 50
                }
            }
        },
        { upsert: true }
    ).catch(() => {});
}

let isAutoBlogWorkerBusy = false;

const AUTO_BLOG_VALID_CATEGORIES = ['Digital Marketing', 'Web Development', 'Instagram Growth', 'Business Tips', 'Tech News', 'College News', 'Education', 'Career Tips', 'General'];
const AUTO_BLOG_TONE_PROMPTS = {
    editorial: 'Write in an authoritative, analytical editorial tone with clear takeaways.',
    conversational: 'Write in a warm, conversational, story-driven tone that feels human and engaging.',
    hinglish_friendly: 'Write in simple, relatable Indian-audience English with practical examples (naturally accessible to Hinglish readers).',
    news_brief: 'Write in a crisp, fast-paced news & insights style focused on key updates, facts, and quick takeaways.'
};

function resolveScheduleCategories(config) {
    const rawList = Array.isArray(config?.scheduleCategories) ? config.scheduleCategories : [];
    const normalized = rawList
        .map((c) => normalizeBlogCategoryChoice(c, ''))
        .filter(Boolean);
    const unique = [...new Set(normalized)];
    if (unique.length) return unique;
    return [normalizeBlogCategoryChoice(config?.defaultCategory, 'Digital Marketing')];
}

function parseQueuedTopicEntry(rawEntry) {
    const clean = String(rawEntry || '').trim();
    if (!clean) return { topic: '', explicitCategory: '' };

    const pipeMatch = clean.match(/^([^|]{2,40})\s*\|\s*(.+)$/);
    if (pipeMatch) {
        const candidateCat = pipeMatch[1].trim();
        const normalizedCat = isAutoBlogCategoryValue(candidateCat)
            ? 'Auto'
            : normalizeBlogCategoryChoice(candidateCat, '');
        if (normalizedCat) {
            return { topic: pipeMatch[2].trim(), explicitCategory: normalizedCat };
        }
    }

    const bracketMatch = clean.match(/^\[([^\]]{2,40})\]\s*(.+)$/);
    if (bracketMatch) {
        const candidateCat = bracketMatch[1].trim();
        const normalizedCat = isAutoBlogCategoryValue(candidateCat)
            ? 'Auto'
            : normalizeBlogCategoryChoice(candidateCat, '');
        if (normalizedCat) {
            return { topic: bracketMatch[2].trim(), explicitCategory: normalizedCat };
        }
    }

    return { topic: clean, explicitCategory: '' };
}

function inferBestCategoryForTopic(topic, allowedCategories = AUTO_BLOG_VALID_CATEGORIES, fallback = 'General') {
    const text = String(topic || '').toLowerCase();
    const pool = allowedCategories.length ? allowedCategories : AUTO_BLOG_VALID_CATEGORIES;
    const matchInPool = (cat) => pool.find((c) => c.toLowerCase() === cat.toLowerCase());

    if (/\b(insta|instagram|reel|reels|creator|influencer|hashtag|viral|social media)\b/i.test(text)) {
        return matchInPool('Instagram Growth') || 'Instagram Growth';
    }
    if (/\b(web|website|html|css|javascript|react|node|next\.?js|coding|developer|ui|ux|hosting|wordpress)\b/i.test(text)) {
        return matchInPool('Web Development') || 'Web Development';
    }
    if (/\b(seo|marketing|google ads|meta ads|ppc|funnel|lead|email marketing|branding|conversion)\b/i.test(text)) {
        return matchInPool('Digital Marketing') || 'Digital Marketing';
    }
    if (/\b(ai|chatgpt|gemini|tech|software|app|gadget|cyber|update|launch|startup tech)\b/i.test(text)) {
        return matchInPool('Tech News') || 'Tech News';
    }
    if (/\b(college|university|exam|exams|date\s*sheet|admit\s*card|result|admission|bpt|mbbs|btech|mba|campus|syllabus|semester|neet|jee)\b/i.test(text)) {
        return matchInPool('College News') || matchInPool('Education') || 'College News';
    }
    if (/\b(career|job|jobs|interview|resume|placement|intern|internship|skill|skills)\b/i.test(text)) {
        return matchInPool('Career Tips') || matchInPool('Education') || 'Career Tips';
    }
    if (/\b(business|startup|agency|freelance|pricing|client|profit|income|sales|roi)\b/i.test(text)) {
        return matchInPool('Business Tips') || 'Business Tips';
    }
    if (/\b(education|course|study|student|students|learning|guide|review)\b/i.test(text)) {
        return matchInPool('Education') || matchInPool('General') || 'Education';
    }
    return pool[0] || normalizeBlogCategoryChoice(fallback, 'General');
}

function pickScheduledCategory(config, parsedEntry, slotOffset = 0) {
    if (parsedEntry?.explicitCategory) {
        return { category: parsedEntry.explicitCategory, nextCursor: Number(config?.categoryCursor || 0) };
    }
    const categories = resolveScheduleCategories(config);
    const mode = config?.categoryRotationMode || 'round_robin';
    const cursor = Math.max(0, Number(config?.categoryCursor || 0));

    if (mode === 'auto_match' && parsedEntry?.topic) {
        return {
            category: inferBestCategoryForTopic(parsedEntry.topic, categories, categories[0]),
            nextCursor: cursor + 1
        };
    }
    if (mode === 'random' && categories.length > 1) {
        const picked = categories[Math.floor(Math.random() * categories.length)];
        return { category: picked, nextCursor: cursor + 1 };
    }
    const idx = (cursor + slotOffset) % categories.length;
    return {
        category: categories[idx] || categories[0],
        nextCursor: (cursor + 1) % Math.max(1, categories.length)
    };
}

function computeNextScheduledRunAt(baseMs, intervalMinutes, config = {}) {
    const safeInterval = Math.max(15, Math.min(10080, Number(intervalMinutes || 1440)));
    let targetMs = Number(baseMs || Date.now()) + safeInterval * 60 * 1000;

    if (config?.activeWindowEnabled) {
        const startHr = Math.max(0, Math.min(23, Math.round(Number(config.activeStartHour ?? 9))));
        const endHr = Math.max(0, Math.min(23, Math.round(Number(config.activeEndHour ?? 22))));
        const istOffsetMs = 330 * 60 * 1000; // +05:30 IST
        const istDate = new Date(targetMs + istOffsetMs);
        const istHour = istDate.getUTCHours();

        const isInsideWindow = startHr <= endHr
            ? (istHour >= startHr && istHour <= endHr)
            : (istHour >= startHr || istHour <= endHr);

        if (!isInsideWindow) {
            const shiftedIst = new Date(istDate.getTime());
            shiftedIst.setUTCMinutes(0, 0, 0);
            if (startHr <= endHr && istHour > endHr) {
                shiftedIst.setUTCDate(shiftedIst.getUTCDate() + 1);
            }
            shiftedIst.setUTCHours(startHr);
            targetMs = shiftedIst.getTime() - istOffsetMs;
        }
    }
    return new Date(targetMs);
}

function buildScheduledBlogNotes(config) {
    const toneKey = String(config?.defaultTone || 'editorial').trim();
    const toneLine = AUTO_BLOG_TONE_PROMPTS[toneKey] || '';
    const extra = String(config?.defaultNotes || '').trim();
    return [toneLine, extra].filter(Boolean).join(' ');
}

async function computeBlogAnalyticsSummary() {
    try {
        const allBlogs = await Blog.find({}, 'title slug category status views aiGenerated date').lean();
        let totalViews = 0;
        let aiBlogsCount = 0;
        let manualBlogsCount = 0;
        let aiTotalViews = 0;
        let manualTotalViews = 0;
        for (const b of allBlogs) {
            const v = Number(b?.views || 0);
            totalViews += v;
            if (b?.aiGenerated) {
                aiBlogsCount += 1;
                aiTotalViews += v;
            } else {
                manualBlogsCount += 1;
                manualTotalViews += v;
            }
        }
        const topBlogs = [...allBlogs]
            .sort((a, b) => Number(b?.views || 0) - Number(a?.views || 0))
            .slice(0, 5)
            .map((b) => ({
                _id: b._id,
                title: b.title,
                slug: b.slug,
                category: b.category || 'General',
                status: b.status || 'Published',
                views: Number(b.views || 0),
                aiGenerated: Boolean(b.aiGenerated),
                date: b.date
            }));
        return { totalViews, aiBlogsCount, manualBlogsCount, aiTotalViews, manualTotalViews, totalBlogs: allBlogs.length, topBlogs };
    } catch (_e) {
        return { totalViews: 0, aiBlogsCount: 0, manualBlogsCount: 0, aiTotalViews: 0, manualTotalViews: 0, totalBlogs: 0, topBlogs: [] };
    }
}

function buildAutoBlogTrackerPayload(config, blogAnalytics = null) {
    const plain = config && typeof config.toObject === 'function' ? config.toObject() : (config || {});
    const queue = Array.isArray(plain.topicQueue) ? plain.topicQueue : [];
    const history = Array.isArray(plain.history) ? plain.history : [];
    const intervalMinutes = Math.max(15, Number(plain.intervalMinutes || 1440));
    const scheduleCategories = resolveScheduleCategories(plain);
    plain.scheduleCategories = scheduleCategories;
    plain.defaultCategory = scheduleCategories[0];

    const upcomingSchedule = [];
    if (plain.enabled) {
        let cursorMs = plain.nextRunAt ? new Date(plain.nextRunAt).getTime() : computeNextScheduledRunAt(Date.now(), intervalMinutes, plain).getTime();
        const slotCount = Math.max(5, Math.min(20, queue.length || 5));
        for (let i = 0; i < slotCount; i++) {
            const rawLine = queue[i] || '';
            const parsed = parseQueuedTopicEntry(rawLine);
            const { category: slotCategory } = pickScheduledCategory(plain, parsed, i);
            upcomingSchedule.push({
                slotIndex: i + 1,
                scheduledAt: new Date(cursorMs).toISOString(),
                topic: parsed.topic || '',
                rawEntry: rawLine,
                isAutoTopic: !parsed.topic,
                category: slotCategory,
                status: plain.defaultStatus || 'Published',
                length: plain.defaultLength || 'medium'
            });
            cursorMs = computeNextScheduledRunAt(cursorMs, intervalMinutes, plain).getTime();
        }
    }

    let scheduledRuns = 0;
    let manualRuns = 0;
    let failedRuns = 0;
    let successRuns = 0;
    history.forEach((h) => {
        const isFailed = h?.outcome === 'failed' || h?.status === 'Failed';
        if (isFailed) failedRuns += 1;
        else successRuns += 1;
        if (h?.source === 'scheduled') scheduledRuns += 1;
        else manualRuns += 1;
    });

    return {
        config: plain,
        upcomingSchedule,
        isWorkerRunning: Boolean(isAutoBlogWorkerBusy),
        stats: {
            totalRuns: history.length,
            successRuns,
            failedRuns,
            scheduledRuns,
            manualRuns,
            queuedTopicsCount: queue.length
        },
        blogAnalytics: blogAnalytics || undefined,
        capabilities: {
            serper: Boolean(process.env.SERPER_API_KEY),
            tavily: Boolean(process.env.TAVILY_API_KEY),
            googleNewsAndJina: true,
            canMirrorImages: canMirrorExternalBlogImages(),
            hasAdminWhatsapp: Boolean(process.env.ADMIN_WHATSAPP_NUMBER)
        },
        serverTime: new Date().toISOString()
    };
}

// 0c. Get AI Auto-Blog Config, Upcoming Schedule & Run History
app.get('/api/admin/blogs/auto-config', async (_req, res) => {
    try {
        const [config, blogAnalytics] = await Promise.all([
            getOrCreateAutoBlogConfig(),
            computeBlogAnalyticsSummary()
        ]);
        res.json({
            success: true,
            ...buildAutoBlogTrackerPayload(config, blogAnalytics)
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message || 'Failed to load auto-blog config' });
    }
});

// 0d. Update AI Auto-Blog Schedule & Settings
app.put('/api/admin/blogs/auto-config', async (req, res) => {
    try {
        const current = await getOrCreateAutoBlogConfig();
        const body = req.body || {};
        const enabled = body.enabled !== undefined ? Boolean(body.enabled) : Boolean(current.enabled);
        let intervalMinutes = body.intervalMinutes !== undefined ? Number(body.intervalMinutes) : Number(current.intervalMinutes || 1440);
        if (!Number.isFinite(intervalMinutes) || intervalMinutes < 15) intervalMinutes = 15;
        if (intervalMinutes > 10080) intervalMinutes = 10080;
        intervalMinutes = Math.round(intervalMinutes);

        let scheduleCategories = resolveScheduleCategories(current);
        if (Array.isArray(body.scheduleCategories)) {
            const cleaned = [...new Set(
                body.scheduleCategories
                    .map((c) => normalizeBlogCategoryChoice(c, ''))
                    .filter(Boolean)
            )];
            if (cleaned.length) scheduleCategories = cleaned;
        } else if (body.defaultCategory !== undefined) {
            scheduleCategories = [normalizeBlogCategoryChoice(body.defaultCategory, 'Digital Marketing')];
        }
        const defaultCategory = scheduleCategories[0] || normalizeBlogCategoryChoice(body.defaultCategory ?? current.defaultCategory, 'Digital Marketing');

        const allowedRotationModes = ['round_robin', 'random', 'auto_match'];
        const rawRotMode = String(body.categoryRotationMode ?? current.categoryRotationMode ?? 'round_robin').trim();
        const categoryRotationMode = allowedRotationModes.includes(rawRotMode) ? rawRotMode : 'round_robin';

        const defaultStatus = (body.defaultStatus ?? current.defaultStatus) === 'Draft' ? 'Draft' : 'Published';
        let defaultInlineImageCount = body.defaultInlineImageCount !== undefined
            ? Number(body.defaultInlineImageCount)
            : Number(current.defaultInlineImageCount !== undefined ? current.defaultInlineImageCount : (current.defaultInlineImages === false ? 0 : 2));
        if (!Number.isFinite(defaultInlineImageCount) || defaultInlineImageCount < 0) defaultInlineImageCount = 0;
        if (defaultInlineImageCount > 5) defaultInlineImageCount = 5;
        defaultInlineImageCount = Math.round(defaultInlineImageCount);
        const defaultInlineImages = defaultInlineImageCount > 0;
        const allowedLengths = ['short', 'medium', 'long', 'comprehensive', 'custom'];
        const rawLength = String(body.defaultLength ?? current.defaultLength ?? 'medium').trim().toLowerCase();
        const defaultLength = allowedLengths.includes(rawLength) ? rawLength : 'medium';
        let defaultCustomWords = body.defaultCustomWords !== undefined ? Number(body.defaultCustomWords) : Number(current.defaultCustomWords || 1000);
        if (!Number.isFinite(defaultCustomWords) || defaultCustomWords < 250) defaultCustomWords = 1000;
        if (defaultCustomWords > 4000) defaultCustomWords = 4000;
        defaultCustomWords = Math.round(defaultCustomWords);

        const defaultUseLiveResearch = body.defaultUseLiveResearch !== undefined
            ? Boolean(body.defaultUseLiveResearch)
            : (current.defaultUseLiveResearch !== false);
        const defaultMirrorImages = body.defaultMirrorImages !== undefined
            ? Boolean(body.defaultMirrorImages)
            : (current.defaultMirrorImages !== false);
        const whatsappAlertsEnabled = body.whatsappAlertsEnabled !== undefined
            ? Boolean(body.whatsappAlertsEnabled)
            : Boolean(current.whatsappAlertsEnabled);
        const whatsappAlertNumber = String(body.whatsappAlertNumber !== undefined ? body.whatsappAlertNumber : (current.whatsappAlertNumber || '')).trim().slice(0, 32);
        const allowedTones = Object.keys(AUTO_BLOG_TONE_PROMPTS);
        const rawTone = String(body.defaultTone ?? current.defaultTone ?? 'editorial').trim();
        const defaultTone = allowedTones.includes(rawTone) ? rawTone : 'editorial';
        const defaultNotes = String(body.defaultNotes !== undefined ? body.defaultNotes : (current.defaultNotes || '')).trim().slice(0, 600);

        const activeWindowEnabled = body.activeWindowEnabled !== undefined ? Boolean(body.activeWindowEnabled) : Boolean(current.activeWindowEnabled);
        let activeStartHour = body.activeStartHour !== undefined ? Number(body.activeStartHour) : Number(current.activeStartHour ?? 9);
        let activeEndHour = body.activeEndHour !== undefined ? Number(body.activeEndHour) : Number(current.activeEndHour ?? 22);
        if (!Number.isFinite(activeStartHour) || activeStartHour < 0 || activeStartHour > 23) activeStartHour = 9;
        if (!Number.isFinite(activeEndHour) || activeEndHour < 0 || activeEndHour > 23) activeEndHour = 22;
        activeStartHour = Math.round(activeStartHour);
        activeEndHour = Math.round(activeEndHour);

        const nichePrompt = String(body.nichePrompt !== undefined ? body.nichePrompt : current.nichePrompt).trim()
            || 'Digital Marketing, SEO, Social Media Growth, Web Development, and Online Business Tips';

        let topicQueue = current.topicQueue || [];
        if (Array.isArray(body.topicQueue)) {
            topicQueue = body.topicQueue.map(t => String(t || '').trim()).filter(Boolean).slice(0, 100);
        } else if (typeof body.topicQueue === 'string') {
            topicQueue = body.topicQueue.split(/\r?\n+/).map(t => t.trim()).filter(Boolean).slice(0, 100);
        }

        let nextRunAt = current.nextRunAt;
        if (!enabled) {
            nextRunAt = null;
        } else if (body.nextRunAt) {
            const parsedNext = new Date(body.nextRunAt);
            if (!isNaN(parsedNext.getTime())) {
                nextRunAt = parsedNext;
            }
        } else if (!current.enabled || body.intervalMinutes !== undefined || body.activeWindowEnabled !== undefined || !current.nextRunAt) {
            nextRunAt = computeNextScheduledRunAt(Date.now(), intervalMinutes, { activeWindowEnabled, activeStartHour, activeEndHour });
        }

        const updated = await AutoBlogConfig.findOneAndUpdate(
            {},
            {
                $set: {
                    enabled,
                    intervalMinutes,
                    defaultCategory,
                    scheduleCategories,
                    categoryRotationMode,
                    defaultStatus,
                    defaultLength,
                    defaultCustomWords,
                    defaultInlineImages,
                    defaultInlineImageCount,
                    defaultUseLiveResearch,
                    defaultMirrorImages,
                    whatsappAlertsEnabled,
                    whatsappAlertNumber,
                    defaultTone,
                    defaultNotes,
                    activeWindowEnabled,
                    activeStartHour,
                    activeEndHour,
                    nichePrompt,
                    topicQueue,
                    nextRunAt
                }
            },
            { new: true, upsert: true }
        );

        res.json({
            success: true,
            ...buildAutoBlogTrackerPayload(updated),
            message: enabled ? 'Auto-Blog Scheduler enabled!' : 'Auto-Blog Scheduler paused.'
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message || 'Failed to save auto-blog config' });
    }
});

// 0d-bis. AI Suggest Fresh Non-Duplicate Topics for Queue
app.post('/api/admin/blogs/suggest-topics', async (req, res) => {
    try {
        const providers = getAiBlogProviderPool();
        if (!providers.length) {
            return res.status(400).json({ success: false, error: 'No AI provider keys configured.' });
        }
        const config = await getOrCreateAutoBlogConfig();
        const body = req.body || {};
        const categories = Array.isArray(body.categories) && body.categories.length
            ? [...new Set(body.categories.map((c) => normalizeBlogCategoryChoice(c, '')).filter(Boolean))]
            : resolveScheduleCategories(config);
        const targetCategories = categories.length ? categories : ['Digital Marketing'];
        const niche = String(body.nichePrompt || config.nichePrompt || '').trim() || 'Digital Marketing, SEO, Web Development, Tech News';
        const count = Math.max(3, Math.min(12, Number(body.count || 6)));

        const existingBlogs = await Blog.find().sort({ date: -1 }).limit(50).select('title').lean();
        const existingTitlesArr = existingBlogs.map((b) => b.title).filter(Boolean);
        const avoidList = [
            ...existingTitlesArr,
            ...(Array.isArray(config.topicQueue) ? config.topicQueue : [])
        ].slice(0, 45).join('\n- ');

        const prompt = `Generate ${count} fresh, high-CTR, SEO-friendly blog topic ideas distributed across these categories: ${targetCategories.join(', ')}.
Niche/Theme focus: ${niche}
${avoidList ? `Do NOT repeat or closely paraphrase these existing/queued titles:\n- ${avoidList}` : ''}

Return ONLY valid JSON:
{
  "topics": [
    { "category": "One of: ${targetCategories.join(' | ')}", "topic": "Specific, engaging blog title idea" }
  ]
}`;

        let suggestions = [];
        let lastErr = '';
        for (const provider of providers) {
            try {
                const raw = await callSingleBlogAiProvider(provider, prompt, { temperature: 0.85, maxTokens: 900, timeoutMs: 18000 });
                const parsed = parseBlogAiJson(raw);
                if (Array.isArray(parsed?.topics) && parsed.topics.length) {
                    suggestions = parsed.topics
                        .map((item) => {
                            const rawTopic = String(item?.topic || item || '').trim();
                            const cat = normalizeBlogCategoryChoice(item?.category, targetCategories[0]);
                            const finalCat = targetCategories.includes(cat) ? cat : targetCategories[0];
                            if (!rawTopic) return null;
                            const dupCheck = checkBlogTopicCannibalization(rawTopic, existingTitlesArr, 0.58);
                            if (dupCheck.isDuplicate) return null;
                            return { category: finalCat, topic: rawTopic, formatted: `${finalCat} | ${rawTopic}` };
                        })
                        .filter(Boolean)
                        .slice(0, count);
                    if (suggestions.length) break;
                }
            } catch (err) {
                lastErr = err.message;
            }
        }

        if (!suggestions.length) {
            throw new Error(lastErr || 'AI could not generate topic suggestions');
        }
        res.json({ success: true, suggestions });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message || 'Failed to suggest topics' });
    }
});

// 0d-ter. Check Topic Cannibalization / Similarity Against Existing Blogs
app.post('/api/admin/blogs/check-topic-similarity', async (req, res) => {
    try {
        const topic = String(req.body?.topic || '').trim();
        if (!topic || topic.length < 4) {
            return res.json({ success: true, isDuplicate: false, matchedTitle: '', score: 0 });
        }
        const existingBlogs = await Blog.find().sort({ date: -1 }).limit(120).select('title').lean();
        const titles = existingBlogs.map((b) => b.title).filter(Boolean);
        const result = checkBlogTopicCannibalization(topic, titles, 0.55);
        res.json({ success: true, ...result });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message || 'Similarity check failed' });
    }
});

// 0e. Trigger Instant AI Blog Generation (Write -> Cross-AI Verify -> Auto-Post or Draft)
app.post('/api/admin/blogs/auto-generate', async (req, res) => {
    const { topic, category, status, image, notes, autoPublish = true, useLiveResearch = true, mirrorImages = true, includeInlineImages = true, inlineImageCount = 2, blogLength = 'medium', customWords = 0 } = req.body || {};
    try {
        const result = await createBlogFromAiPipeline({
            topic,
            category,
            status,
            image,
            notes,
            source: 'manual',
            autoPublish: autoPublish !== false,
            useLiveResearch: useLiveResearch !== false,
            mirrorImages: mirrorImages !== false,
            includeInlineImages: includeInlineImages !== false && Number(inlineImageCount) !== 0,
            inlineImageCount,
            blogLength,
            customWords
        });
        res.json({ success: true, ...result });
    } catch (error) {
        console.error('AI blog auto-generate error:', error);
        await recordAutoBlogFailure({
            topic,
            source: 'manual',
            category,
            errorMessage: error.message || 'AI blog generation failed',
            executionSteps: error.executionSteps,
            durationMs: error.durationMs
        });
        res.status(500).json({ success: false, error: error.message || 'AI blog generation failed' });
    }
});

// 0e-stream. Live Progress Streaming + Cancellable Manual AI Blog Generation (NDJSON)
app.post('/api/admin/blogs/auto-generate-stream', async (req, res) => {
    const { topic, category, status, image, notes, autoPublish = true, useLiveResearch = true, mirrorImages = true, includeInlineImages = true, inlineImageCount = 2, blogLength = 'medium', customWords = 0 } = req.body || {};

    res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    const abortCtrl = new AbortController();
    const sendLine = (obj) => {
        if (res.writableEnded || res.destroyed) return;
        try {
            res.write(JSON.stringify(obj) + '\n');
        } catch (_e) { }
    };

    res.on('close', () => {
        if (!res.writableEnded) {
            abortCtrl.abort();
        }
    });

    sendLine({
        type: 'progress',
        percent: 4,
        stageIndex: 1,
        stageKey: 'research',
        stageStatus: 'active',
        title: 'Initializing Multi-AI Blog Pipeline',
        detail: 'Connecting to research & AI providers...'
    });

    try {
        const result = await createBlogFromAiPipeline({
            topic,
            category,
            status,
            image,
            notes,
            source: 'manual',
            autoPublish: autoPublish !== false,
            useLiveResearch: useLiveResearch !== false,
            mirrorImages: mirrorImages !== false,
            includeInlineImages: includeInlineImages !== false && Number(inlineImageCount) !== 0,
            inlineImageCount,
            blogLength,
            customWords,
            signal: abortCtrl.signal,
            onProgress: (payload) => sendLine({ type: 'progress', ...payload })
        });

        if (abortCtrl.signal.aborted) {
            sendLine({ type: 'cancelled', message: 'Generation cancelled by user.' });
            return res.end();
        }

        sendLine({
            type: 'progress',
            percent: 100,
            stageIndex: 4,
            stageKey: 'publish',
            stageStatus: 'done',
            title: result.published ? 'Published & Logged!' : 'Draft Loaded & Ready!',
            detail: result.published ? `Saved "${result.blog?.title || 'Blog'}"` : 'Draft ready for editor'
        });
        sendLine({ type: 'done', success: true, ...result });
        res.end();
    } catch (error) {
        if (error?.code === 'ABORTED_BY_USER' || abortCtrl.signal.aborted) {
            console.log('🛑 [AutoBlog Manual] Generation cancelled by admin user.');
            sendLine({ type: 'cancelled', message: 'Generation cancelled by user.' });
            return res.end();
        }
        console.error('AI blog auto-generate-stream error:', error);
        await recordAutoBlogFailure({
            topic,
            source: 'manual',
            category,
            errorMessage: error.message || 'AI blog generation failed',
            executionSteps: error.executionSteps,
            durationMs: error.durationMs
        });
        sendLine({ type: 'error', success: false, error: error.message || 'AI blog generation failed' });
        res.end();
    }
});

// 0f. Trigger Next Scheduled Slot Immediately (Uses Queue + Multi-Category Rotation + Scheduler Defaults)
app.post('/api/admin/blogs/auto-run-now', async (_req, res) => {
    if (isAutoBlogWorkerBusy) {
        return res.status(409).json({ success: false, error: 'A scheduled AI blog run is already in progress.' });
    }
    isAutoBlogWorkerBusy = true;
    let nextTopic = '';
    let targetCategory = 'Digital Marketing';
    try {
        const config = await getOrCreateAutoBlogConfig();
        const nextRunAt = config.enabled
            ? computeNextScheduledRunAt(Date.now(), config.intervalMinutes || 1440, config)
            : config.nextRunAt;
        const queue = Array.isArray(config.topicQueue) ? [...config.topicQueue] : [];
        const rawEntry = queue.length > 0 ? queue.shift() : '';
        const parsedEntry = parseQueuedTopicEntry(rawEntry);
        nextTopic = parsedEntry.topic;
        const picked = pickScheduledCategory(config, parsedEntry, 0);
        targetCategory = picked.category;

        await AutoBlogConfig.updateOne(
            { _id: config._id },
            { $set: { nextRunAt, topicQueue: queue, categoryCursor: picked.nextCursor } }
        );

        const schedImgCount = Number(config.defaultInlineImageCount !== undefined ? config.defaultInlineImageCount : (config.defaultInlineImages === false ? 0 : 2));
        const result = await createBlogFromAiPipeline({
            topic: nextTopic,
            category: targetCategory,
            status: config.defaultStatus || 'Published',
            nichePrompt: config.nichePrompt,
            notes: buildScheduledBlogNotes(config),
            useLiveResearch: config.defaultUseLiveResearch !== false,
            mirrorImages: config.defaultMirrorImages !== false,
            whatsappAlertsEnabled: Boolean(config.whatsappAlertsEnabled),
            whatsappAlertNumber: config.whatsappAlertNumber || '',
            blogLength: config.defaultLength || 'medium',
            customWords: config.defaultCustomWords || 1000,
            includeInlineImages: schedImgCount > 0,
            inlineImageCount: schedImgCount,
            source: 'scheduled',
            autoPublish: true
        });
        const [refreshed, blogAnalytics] = await Promise.all([
            getOrCreateAutoBlogConfig(),
            computeBlogAnalyticsSummary()
        ]);
        res.json({
            success: true,
            message: `Scheduled slot executed: ${result?.blog?.title || 'Blog posted'}`,
            ...result,
            ...buildAutoBlogTrackerPayload(refreshed, blogAnalytics)
        });
    } catch (error) {
        console.error('AI blog auto-run-now error:', error);
        await recordAutoBlogFailure({
            topic: nextTopic,
            source: 'scheduled',
            category: targetCategory,
            errorMessage: error.message || 'Scheduled run failed',
            executionSteps: error.executionSteps,
            durationMs: error.durationMs
        });
        res.status(500).json({ success: false, error: error.message || 'Failed to run scheduled slot now' });
    } finally {
        isAutoBlogWorkerBusy = false;
    }
});

let autoBlogTransientRetryCount = 0;

function isTransientAutoBlogNetworkError(err) {
    const msg = String(err?.message || err || '');
    return /ENOTFOUND|EAI_AGAIN|ECONNRESET|ECONNREFUSED|ETIMEDOUT|MongoNetworkError|MongoServerSelectionError|Topology is closed/i.test(msg);
}

function startAutoBlogWorker() {
    console.log('🤖 AI Auto-Blog Scheduler initialized (checking every 60 seconds).');

    const checkAndPublishScheduledBlog = async () => {
        if (isAutoBlogWorkerBusy) return;
        if (mongoose.connection.readyState !== 1) return;
        isAutoBlogWorkerBusy = true;
        let nextTopic = '';
        let poppedQueueEntry = '';
        let previousCursor = 0;
        let targetCategory = 'Digital Marketing';
        let activeConfigRef = null;
        try {
            const now = new Date();
            const config = await AutoBlogConfig.findOne({ enabled: true, nextRunAt: { $lte: now } });
            if (!config) return;
            activeConfigRef = config;
            previousCursor = Number(config.categoryCursor || 0);

            const nextRunAt = computeNextScheduledRunAt(Date.now(), config.intervalMinutes || 1440, config);
            const queue = Array.isArray(config.topicQueue) ? [...config.topicQueue] : [];

            // Cannibalization guard: skip queued topics that heavily duplicate existing blogs
            const existingTitles = (await Blog.find().sort({ date: -1 }).limit(100).select('title').lean())
                .map((b) => b.title)
                .filter(Boolean);

            let rawEntry = '';
            let parsedEntry = { topic: '', explicitCategory: '' };
            while (queue.length > 0) {
                rawEntry = queue.shift();
                parsedEntry = parseQueuedTopicEntry(rawEntry);
                if (!parsedEntry.topic) break;
                const dup = checkBlogTopicCannibalization(parsedEntry.topic, existingTitles, 0.72);
                if (!dup.isDuplicate) break;
                console.log(`🛡️ [AutoBlog Cannibalization Guard] Skipped queued topic "${parsedEntry.topic}" (matched "${dup.matchedTitle}", score ${dup.score})`);
                rawEntry = '';
                parsedEntry = { topic: '', explicitCategory: '' };
            }

            poppedQueueEntry = rawEntry || '';
            nextTopic = parsedEntry.topic;
            const picked = pickScheduledCategory(config, parsedEntry, 0);
            targetCategory = picked.category;

            await AutoBlogConfig.updateOne(
                { _id: config._id },
                { $set: { nextRunAt, topicQueue: queue, categoryCursor: picked.nextCursor } }
            );

            console.log(`🤖 [AutoBlog Scheduler] Running scheduled generation [${targetCategory}]${nextTopic ? ` for topic "${nextTopic}"` : ''}...`);
            const schedImgCount = Number(config.defaultInlineImageCount !== undefined ? config.defaultInlineImageCount : (config.defaultInlineImages === false ? 0 : 2));
            await createBlogFromAiPipeline({
                topic: nextTopic,
                category: targetCategory,
                status: config.defaultStatus || 'Published',
                nichePrompt: config.nichePrompt,
                notes: buildScheduledBlogNotes(config),
                useLiveResearch: config.defaultUseLiveResearch !== false,
                mirrorImages: config.defaultMirrorImages !== false,
                whatsappAlertsEnabled: Boolean(config.whatsappAlertsEnabled),
                whatsappAlertNumber: config.whatsappAlertNumber || '',
                blogLength: config.defaultLength || 'medium',
                customWords: config.defaultCustomWords || 1000,
                includeInlineImages: schedImgCount > 0,
                inlineImageCount: schedImgCount,
                source: 'scheduled',
                autoPublish: true
            });
            autoBlogTransientRetryCount = 0;
            console.log(`✅ [AutoBlog Scheduler] Published scheduled blog! Next run: ${nextRunAt.toISOString()}`);
        } catch (err) {
            console.error('❌ [AutoBlog Scheduler] Run failed:', err.message);
            if (activeConfigRef && isTransientAutoBlogNetworkError(err) && autoBlogTransientRetryCount < 3) {
                autoBlogTransientRetryCount += 1;
                const retryAt = new Date(Date.now() + 5 * 60 * 1000);
                const restoreUpdate = {
                    $set: {
                        nextRunAt: retryAt,
                        categoryCursor: previousCursor
                    }
                };
                if (poppedQueueEntry) {
                    restoreUpdate.$push = { topicQueue: { $each: [poppedQueueEntry], $position: 0 } };
                }
                await AutoBlogConfig.updateOne({ _id: activeConfigRef._id }, restoreUpdate).catch(() => {});
                console.warn(`⏳ [AutoBlog Scheduler] Transient network/DNS issue; rescheduled retry #${autoBlogTransientRetryCount} for ${retryAt.toISOString()}`);
            } else {
                autoBlogTransientRetryCount = 0;
            }
            await recordAutoBlogFailure({
                topic: nextTopic,
                source: 'scheduled',
                category: targetCategory,
                errorMessage: err.message,
                executionSteps: err.executionSteps,
                durationMs: err.durationMs
            });
            if (activeConfigRef?.whatsappAlertsEnabled) {
                sendAutoBlogWhatsAppAlert({
                    title: nextTopic || 'Auto-selected Topic',
                    category: targetCategory,
                    source: 'scheduled',
                    errorMessage: err.message,
                    isFailure: true,
                    targetNumber: activeConfigRef.whatsappAlertNumber || ''
                }).catch(() => {});
            }
        } finally {
            isAutoBlogWorkerBusy = false;
        }
    };

    setTimeout(checkAndPublishScheduledBlog, 15000);
    setInterval(checkAndPublishScheduledBlog, 60 * 1000);
}

// 1. Save New Blog (Admin Only)
app.post('/api/add-blog', checkAuth, checkAdmin, requirePermission('content'), async (req, res) => {
    try {
        const {
            title, image, content, slug,
            category, status, tags, metaTitle, metaDesc,
            ctaMode, ctaBadge, ctaHeading, ctaBody, ctaBtnLabel, ctaBtnHref, ctaShowWa
        } = req.body || {};

        const cleanTitle = String(title || '').trim();
        if (!cleanTitle) {
            return res.status(400).json({ success: false, error: 'Blog title is required.' });
        }

        const uniqueSlug = await resolveUniqueBlogSlug(slug, cleanTitle);
        const resolvedImage = typeof image === 'string' && image.trim()
            ? await resolveBlogImageUrl(image)
            : '';

        const cleanCatAdd = normalizeBlogCategoryChoice(category, 'General');
        const cleanCtaModeAdd = ['auto', 'custom', 'none'].includes(String(ctaMode || '').trim()) ? String(ctaMode).trim() : 'auto';

        const newBlog = new Blog({
            title: cleanTitle,
            image: resolvedImage,
            content: typeof content === 'string' ? content : '',
            slug: uniqueSlug,
            category: cleanCatAdd,
            status: String(status || '').trim() || 'Published',
            tags: typeof tags === 'string' ? tags.trim() : '',
            metaTitle: typeof metaTitle === 'string' ? metaTitle.trim() : '',
            metaDesc: typeof metaDesc === 'string' ? metaDesc.trim() : '',
            ctaMode: cleanCtaModeAdd,
            ctaBadge: String(ctaBadge || '').trim().slice(0, 80),
            ctaHeading: String(ctaHeading || '').trim().slice(0, 140),
            ctaBody: String(ctaBody || '').trim().slice(0, 260),
            ctaBtnLabel: String(ctaBtnLabel || '').trim().slice(0, 60),
            ctaBtnHref: sanitizeBlogCtaHref(ctaBtnHref, `/blog?category=${encodeURIComponent(cleanCatAdd)}`),
            ctaShowWa: ctaShowWa !== false
        });

        await newBlog.save();
        if (newBlog.status === 'Published') {
            const origin = resolvePublicSiteOrigin(req);
            pingIndexNowForUrls([`${origin}/blog/${encodeURIComponent(newBlog.slug)}`, `${origin}/blog`, `${origin}/sitemap.xml`], origin).catch(() => {});
        }
        res.json({ success: true, message: "Blog Posted Successfully!", blog: newBlog });
    } catch (error) {
        console.error("Error saving blog:", error);
        res.status(500).json({ success: false, error: error.message || "Error saving blog" });
    }
});

// 2. Edit (Update) Blog (Admin Only)
app.put('/api/edit-blog/:id', checkAuth, checkAdmin, requirePermission('content'), async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, error: "Invalid blog ID" });
        }

        const {
            title, image, content, slug,
            category, status, tags, metaTitle, metaDesc,
            ctaMode, ctaBadge, ctaHeading, ctaBody, ctaBtnLabel, ctaBtnHref, ctaShowWa
        } = req.body || {};

        const cleanTitle = String(title || '').trim();
        if (!cleanTitle) {
            return res.status(400).json({ success: false, error: 'Blog title is required.' });
        }

        const uniqueSlug = await resolveUniqueBlogSlug(slug, cleanTitle, id);
        const resolvedImage = typeof image === 'string' && image.trim()
            ? await resolveBlogImageUrl(image)
            : '';

        const cleanCatEdit = normalizeBlogCategoryChoice(category, 'General');
        const cleanCtaModeEdit = ['auto', 'custom', 'none'].includes(String(ctaMode || '').trim()) ? String(ctaMode).trim() : 'auto';

        const updatedBlog = await Blog.findByIdAndUpdate(
            id,
            {
                title: cleanTitle,
                image: resolvedImage,
                content: typeof content === 'string' ? content : '',
                slug: uniqueSlug,
                category: cleanCatEdit,
                status: String(status || '').trim() || 'Published',
                tags: typeof tags === 'string' ? tags.trim() : '',
                metaTitle: typeof metaTitle === 'string' ? metaTitle.trim() : '',
                metaDesc: typeof metaDesc === 'string' ? metaDesc.trim() : '',
                ctaMode: cleanCtaModeEdit,
                ctaBadge: String(ctaBadge || '').trim().slice(0, 80),
                ctaHeading: String(ctaHeading || '').trim().slice(0, 140),
                ctaBody: String(ctaBody || '').trim().slice(0, 260),
                ctaBtnLabel: String(ctaBtnLabel || '').trim().slice(0, 60),
                ctaBtnHref: sanitizeBlogCtaHref(ctaBtnHref, `/blog?category=${encodeURIComponent(cleanCatEdit)}`),
                ctaShowWa: ctaShowWa !== false,
                translations: {}
            },
            { new: true }
        );

        if (!updatedBlog) {
            return res.status(404).json({ success: false, error: "Blog not found" });
        }

        if (updatedBlog.status === 'Published') {
            const origin = resolvePublicSiteOrigin(req);
            pingIndexNowForUrls([`${origin}/blog/${encodeURIComponent(updatedBlog.slug)}`, `${origin}/blog`, `${origin}/sitemap.xml`], origin).catch(() => {});
        }

        res.json({ success: true, message: "Blog Updated Successfully!", blog: updatedBlog });
    } catch (error) {
        console.error("Error updating blog:", error);
        res.status(500).json({ success: false, error: error.message || "Update failed" });
    }
});
// 3. Delete Blog (Admin Only 🔒)
app.delete('/api/delete-blog/:id', checkAuth, checkAdmin, requirePermission('content'), async (req, res) => {
    try {
        await Blog.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: "Blog Deleted!" });
    } catch (error) {
        console.error("Error deleting blog:", error);
        res.status(500).json({ success: false, error: "Delete failed" });
    }
});

// 3b. Quick Status Toggle (Published <-> Draft)
app.patch('/api/admin/blogs/:id/status', async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, error: 'Invalid blog ID' });
        }
        const nextStatus = req.body?.status === 'Draft' ? 'Draft' : 'Published';
        const updated = await Blog.findByIdAndUpdate(id, { $set: { status: nextStatus } }, { new: true });
        if (!updated) return res.status(404).json({ success: false, error: 'Blog not found' });
        if (nextStatus === 'Published' && updated.slug) {
            const origin = resolvePublicSiteOrigin(req);
            pingIndexNowForUrls([`${origin}/blog/${encodeURIComponent(updated.slug)}`, `${origin}/sitemap.xml`], origin).catch(() => {});
        }
        res.json({ success: true, blog: updated, message: `Blog marked as ${nextStatus}` });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message || 'Status update failed' });
    }
});

// 3c. Bulk Blog Actions (publish / draft / delete / category)
app.post('/api/admin/blogs/bulk', async (req, res) => {
    try {
        const rawIds = Array.isArray(req.body?.ids) ? req.body.ids : [];
        const validIds = rawIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
        const action = String(req.body?.action || '').trim().toLowerCase();
        if (!validIds.length) {
            return res.status(400).json({ success: false, error: 'Select at least one blog.' });
        }

        if (action === 'delete') {
            const delRes = await Blog.deleteMany({ _id: { $in: validIds } });
            return res.json({ success: true, affected: delRes.deletedCount || 0, message: `Deleted ${delRes.deletedCount || 0} blog(s).` });
        }
        if (action === 'publish' || action === 'draft') {
            const nextStatus = action === 'draft' ? 'Draft' : 'Published';
            const updRes = await Blog.updateMany({ _id: { $in: validIds } }, { $set: { status: nextStatus } });
            if (nextStatus === 'Published') {
                const origin = resolvePublicSiteOrigin(req);
                const publishedList = await Blog.find({ _id: { $in: validIds } }).select('slug').lean();
                const pingUrls = publishedList.filter((b) => b.slug).map((b) => `${origin}/blog/${encodeURIComponent(b.slug)}`);
                if (pingUrls.length) pingIndexNowForUrls([...pingUrls, `${origin}/sitemap.xml`], origin).catch(() => {});
            }
            return res.json({ success: true, affected: updRes.modifiedCount || 0, message: `Updated ${validIds.length} blog(s) to ${nextStatus}.` });
        }
        if (action === 'category') {
            const nextCategory = normalizeBlogCategoryChoice(req.body?.category, 'General');
            const updRes = await Blog.updateMany({ _id: { $in: validIds } }, { $set: { category: nextCategory } });
            return res.json({ success: true, affected: updRes.modifiedCount || 0, message: `Moved ${validIds.length} blog(s) to ${nextCategory}.` });
        }

        return res.status(400).json({ success: false, error: 'Unknown bulk action.' });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message || 'Bulk action failed' });
    }
});

// 3d. AI Rewrite / Refresh Existing Blog (Preserves SEO Slug & Views)
app.post('/api/admin/blogs/:id/ai-refresh', async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, error: 'Invalid blog ID' });
        }
        const existing = await Blog.findById(id);
        if (!existing) {
            return res.status(404).json({ success: false, error: 'Blog not found' });
        }

        const config = await getOrCreateAutoBlogConfig().catch(() => null);
        const { article, realImageUrl, usedImageUsage, aiMeta } = await generateAndVerifyBlogWithAI({
            topic: existing.title,
            category: existing.category || 'General',
            nichePrompt: config?.nichePrompt || existing.category || 'Digital Marketing',
            notes: 'Refresh and upgrade this existing article for 2026 with fresh live facts, updated comparison table if applicable, cleaner structure, and FAQ Q&As. Preserve core topic intent while elevating depth and SEO.',
            useLiveResearch: true,
            includeInlineImages: true,
            inlineImageCount: 2,
            blogLength: 'medium',
            excludeImageUrls: existing.image ? [existing.image] : []
        });

        let finalImage = realImageUrl || existing.image || pickUnusedFallbackCover(article.category, usedImageUsage?.usedSet, usedImageUsage?.usageCounts);
        if (canMirrorExternalBlogImages()) {
            const [hostedCover, inlineMirrorRes] = await Promise.all([
                finalImage ? mirrorExternalImageToCloudOrImgBB(finalImage, existing.slug || 'refresh') : Promise.resolve(''),
                mirrorInlineBlogImages(article.content, existing.slug || 'refresh')
            ]);
            if (hostedCover) finalImage = hostedCover;
            if (inlineMirrorRes?.html) article.content = inlineMirrorRes.html;
        }
        const finalSocialCaption = String(article.socialCaption || '').trim() || buildFallbackSocialCaption({
            title: article.title,
            category: article.category,
            slug: existing.slug,
            tags: article.tags,
            metaDesc: article.metaDesc
        });

        existing.title = article.title;
        existing.content = article.content;
        existing.image = finalImage;
        existing.category = article.category;
        existing.tags = article.tags;
        existing.metaTitle = article.metaTitle;
        existing.metaDesc = article.metaDesc;
        existing.socialCaption = finalSocialCaption;
        existing.translations = {};
        existing.date = new Date();
        existing.lastRefreshedAt = new Date();
        await existing.save();
        if (existing.status === 'Published' && existing.slug) {
            const origin = resolvePublicSiteOrigin(req);
            pingIndexNowForUrls([`${origin}/blog/${encodeURIComponent(existing.slug)}`, `${origin}/sitemap.xml`], origin).catch(() => {});
        }

        await AutoBlogConfig.findOneAndUpdate(
            {},
            {
                $push: {
                    history: {
                        $each: [{
                            topic: existing.title,
                            title: existing.title,
                            slug: existing.slug,
                            blogId: String(existing._id),
                            category: existing.category,
                            image: existing.image,
                            inlineImageCount: Number(aiMeta.inlineImageCount || 0),
                            status: existing.status,
                            outcome: 'success',
                            errorMessage: '',
                            source: 'refresh',
                            writerModel: aiMeta.writerModel,
                            verifierModel: aiMeta.verifierModel,
                            verificationNotes: aiMeta.verificationNotes,
                            researchProvider: aiMeta.researchProvider,
                            lengthLabel: aiMeta.lengthLabel,
                            wordCount: aiMeta.wordCount,
                            socialCaption: finalSocialCaption,
                            durationMs: Number(aiMeta.durationMs || 0),
                            executionSteps: (aiMeta.executionSteps || []).slice(0, 15),
                            createdAt: new Date()
                        }],
                        $position: 0,
                        $slice: 50
                    }
                }
            },
            { upsert: true }
        ).catch(() => {});

        res.json({ success: true, blog: existing, aiMeta, message: 'Blog refreshed & upgraded via AI!' });
    } catch (error) {
        console.error('AI blog refresh error:', error);
        res.status(500).json({ success: false, error: error.message || 'AI refresh failed' });
    }
});

// ==========================================
// 🌐 FREE MULTI-LANGUAGE BLOG TRANSLATOR + DB CACHE (₹0 Token Cost)
// ==========================================
const BLOG_SUPPORTED_LANGUAGES = {
    en: { code: 'en', label: 'English', nativeLabel: 'English', dir: 'ltr' },
    hi: { code: 'hi', label: 'Hindi', nativeLabel: 'हिंदी (Hindi)', dir: 'ltr' },
    pa: { code: 'pa', label: 'Punjabi', nativeLabel: 'ਪੰਜਾਬੀ (Punjabi)', dir: 'ltr' },
    mr: { code: 'mr', label: 'Marathi', nativeLabel: 'मराठी (Marathi)', dir: 'ltr' },
    ta: { code: 'ta', label: 'Tamil', nativeLabel: 'தமிழ் (Tamil)', dir: 'ltr' },
    bn: { code: 'bn', label: 'Bengali', nativeLabel: 'বাংলা (Bengali)', dir: 'ltr' },
    gu: { code: 'gu', label: 'Gujarati', nativeLabel: 'ગુજરાતી (Gujarati)', dir: 'ltr' },
    es: { code: 'es', label: 'Spanish', nativeLabel: 'Español (Spanish)', dir: 'ltr' },
    fr: { code: 'fr', label: 'French', nativeLabel: 'Français (French)', dir: 'ltr' },
    de: { code: 'de', label: 'German', nativeLabel: 'Deutsch (German)', dir: 'ltr' },
    ar: { code: 'ar', label: 'Arabic', nativeLabel: 'العربية (Arabic)', dir: 'rtl' }
};

function normalizeBlogLangCode(rawLang) {
    const code = String(rawLang || '').trim().toLowerCase().split(/[-_]/)[0];
    return BLOG_SUPPORTED_LANGUAGES[code] ? code : 'en';
}

function splitHtmlIntoTranslatableChunks(html, maxLen = 2200) {
    const raw = String(html || '');
    if (!raw) return [];
    if (raw.length <= maxLen) return [raw];

    const tokens = raw.split(/(<\/(?:figure|p|h[1-6]|ul|ol|li|blockquote|div|table|section)>|<br\s*\/?>|<hr\s*\/?>)/gi);
    const chunks = [];
    let current = '';

    for (const token of tokens) {
        if (!token) continue;
        if ((current.length + token.length) > maxLen && current.trim()) {
            chunks.push(current);
            current = '';
        }
        if (token.length > maxLen) {
            const subParts = token.match(new RegExp(`.{1,${maxLen}}(?:\\s|$)|.{1,${maxLen}}`, 'g')) || [token];
            for (const sub of subParts) {
                if ((current.length + sub.length) > maxLen && current.trim()) {
                    chunks.push(current);
                    current = '';
                }
                current += sub;
            }
        } else {
            current += token;
        }
    }
    if (current.trim()) chunks.push(current);
    return chunks;
}

function repairTranslatedHtmlTags(html) {
    return String(html || '')
        .replace(/<\s+\//g, '</')
        .replace(/<\/\s+([a-z0-9]+)\s*>/gi, '</$1>')
        .replace(/<\s+([a-z0-9]+)(\s|>)/gi, '<$1$2')
        .replace(/\s+>/g, '>');
}

async function translateChunkViaFreeGoogle(chunk, targetLang) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
        const body = new URLSearchParams({
            client: 'gtx',
            sl: 'auto',
            tl: targetLang,
            dt: 't',
            q: chunk
        });
        const res = await fetch('https://translate.googleapis.com/translate_a/single', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
            body,
            signal: ctrl.signal
        });
        if (!res.ok) throw new Error(`Google Translate HTTP ${res.status}`);
        const data = await res.json();
        const translated = Array.isArray(data?.[0]) ? data[0].map(part => part?.[0] || '').join('') : '';
        if (!translated.trim()) throw new Error('Empty Google Translate result');
        return translated;
    } finally {
        clearTimeout(timer);
    }
}

async function translatePlainTextViaMyMemory(text, targetLang) {
    const clean = String(text || '').trim();
    if (!clean) return '';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
        const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(clean.slice(0, 480))}&langpair=${encodeURIComponent(`en|${targetLang}`)}`;
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) throw new Error(`MyMemory HTTP ${res.status}`);
        const data = await res.json();
        const translated = data?.responseData?.translatedText;
        if (!translated) throw new Error('Empty MyMemory result');
        return translated;
    } finally {
        clearTimeout(timer);
    }
}

async function translateTextOrHtmlFree(input, targetLang, { isHtml = false } = {}) {
    let raw = String(input || '').trim();
    if (!raw) return '';

    const preservedImgTags = [];
    if (isHtml) {
        raw = raw.replace(/<img\b[^>]*>/gi, (tag) => {
            const idx = preservedImgTags.length;
            preservedImgTags.push(tag);
            return `[[VIMG_${idx}]]`;
        });
    }

    const chunks = isHtml ? splitHtmlIntoTranslatableChunks(raw, 2200) : [raw.slice(0, 4000)];
    const translatedChunks = [];

    for (const chunk of chunks) {
        try {
            const out = await translateChunkViaFreeGoogle(chunk, targetLang);
            translatedChunks.push(isHtml ? repairTranslatedHtmlTags(out) : out);
        } catch (googleErr) {
            if (!isHtml && chunk.length <= 480) {
                try {
                    const mmOut = await translatePlainTextViaMyMemory(chunk, targetLang);
                    translatedChunks.push(mmOut);
                    continue;
                } catch (_mmErr) { }
            }
            throw googleErr;
        }
    }

    let joined = translatedChunks.join(isHtml ? '\n' : ' ');
    if (isHtml && preservedImgTags.length) {
        joined = joined.replace(/\[\[\s*VIMG[_\s-]*(\d+)\s*\]\]/gi, (_m, idx) => preservedImgTags[Number(idx)] || '');
    }
    return joined;
}

function shouldSkipBlogTranslation(blog, targetLang) {
    if (!blog) return true;
    if (targetLang === 'en') {
        const sample = `${blog.title || ''} ${blog.metaDesc || ''}`;
        // Skip translating if already English/ASCII; translate if source is non-Latin (e.g. Hindi)
        return !/[\u0900-\u0DFF\u0600-\u06FF]/.test(sample);
    }
    return false;
}

async function getLocalizedBlogObject(blog, rawLang, { fullContent = true } = {}) {
    if (!blog) return blog;
    const targetLang = normalizeBlogLangCode(rawLang);
    const langMeta = BLOG_SUPPORTED_LANGUAGES[targetLang] || BLOG_SUPPORTED_LANGUAGES.en;

    const baseTitle = blog.title || blog.titleHinglish || blog.titleHindi || '';
    const baseContent = blog.content || blog.contentHinglish || blog.contentHindi || '';

    if (shouldSkipBlogTranslation({ title: baseTitle, metaDesc: blog.metaDesc }, targetLang)) {
        return { ...blog, activeLang: 'en', langDir: 'ltr' };
    }

    // Fast path: legacy Hindi fields if targetLang === 'hi' and no translation cache yet
    const cached = blog.translations?.[targetLang];
    if (fullContent && cached?.title && cached?.content) {
        return {
            ...blog,
            title: cached.title,
            content: cached.content,
            metaTitle: cached.metaTitle || blog.metaTitle,
            metaDesc: cached.metaDesc || blog.metaDesc,
            tags: cached.tags || blog.tags,
            activeLang: targetLang,
            langDir: langMeta.dir
        };
    }
    if (!fullContent && cached?.title) {
        return {
            ...blog,
            title: cached.title,
            metaDesc: cached.metaDesc || blog.metaDesc,
            tags: cached.tags || blog.tags,
            activeLang: targetLang,
            langDir: langMeta.dir
        };
    }

    try {
        const nextCache = { ...(cached || {}) };

        if (!nextCache.title && baseTitle) {
            nextCache.title = await translateTextOrHtmlFree(baseTitle, targetLang, { isHtml: false });
        }
        if (!nextCache.metaDesc && blog.metaDesc) {
            nextCache.metaDesc = await translateTextOrHtmlFree(blog.metaDesc, targetLang, { isHtml: false });
        }

        if (fullContent) {
            if (!nextCache.content && baseContent) {
                nextCache.content = await translateTextOrHtmlFree(baseContent, targetLang, { isHtml: true });
            }
            if (!nextCache.metaTitle && blog.metaTitle) {
                nextCache.metaTitle = await translateTextOrHtmlFree(blog.metaTitle, targetLang, { isHtml: false });
            }
            if (!nextCache.tags && blog.tags) {
                nextCache.tags = await translateTextOrHtmlFree(blog.tags, targetLang, { isHtml: false });
            }
        }

        nextCache.translatedAt = new Date().toISOString();

        if (blog._id) {
            await Blog.updateOne(
                { _id: blog._id },
                { $set: { [`translations.${targetLang}`]: nextCache } }
            ).catch(() => {});
        }

        return {
            ...blog,
            title: nextCache.title || baseTitle,
            content: fullContent ? (nextCache.content || baseContent) : baseContent,
            metaTitle: nextCache.metaTitle || blog.metaTitle,
            metaDesc: nextCache.metaDesc || blog.metaDesc,
            tags: nextCache.tags || blog.tags,
            activeLang: targetLang,
            langDir: langMeta.dir
        };
    } catch (err) {
        console.warn(`⚠️ Free blog translation (${targetLang}) failed, falling back to original:`, err.message);
        return { ...blog, activeLang: 'en', langDir: 'ltr' };
    }
}

app.get('/api/blog-languages', (_req, res) => {
    res.json({ success: true, languages: Object.values(BLOG_SUPPORTED_LANGUAGES) });
});

// 4. Get All Blogs (Public 🌍 - For Blog Page, with optional ?lang=xx)
app.get('/api/blogs', async (req, res) => {
    try {
        res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        const blogs = await Blog.find().sort({ date: -1 }).lean(); // Newest first
        const wantsRaw = req.query.raw === '1' && isAdminCookieRequest(req);
        if (wantsRaw) {
            return res.json(blogs);
        }

        const requestedLang = req.query.lang ? normalizeBlogLangCode(req.query.lang) : 'en';
        let outputBlogs = blogs;

        if (requestedLang !== 'en' || req.query.lang === 'en') {
            let uncachedTranslateCount = 0;
            outputBlogs = await Promise.all(blogs.map(async (b) => {
                const alreadyCached = Boolean(b.translations?.[requestedLang]?.title);
                if (!alreadyCached && requestedLang !== 'en') {
                    if (uncachedTranslateCount >= 12) {
                        return { ...b, activeLang: 'en', langDir: 'ltr' };
                    }
                    uncachedTranslateCount += 1;
                }
                return getLocalizedBlogObject(b, requestedLang, { fullContent: false });
            }));
        }

        const settings = await getOrCreateSiteSettings().catch(() => null);
        if (settings?.hideOwnerName) {
            return res.json(outputBlogs.map((b) => ({
                ...b,
                title: maskOwnerNameText(b.title),
                content: maskOwnerNameText(b.content),
                metaTitle: maskOwnerNameText(b.metaTitle),
                metaDesc: maskOwnerNameText(b.metaDesc),
                tags: maskOwnerNameText(b.tags)
            })));
        }
        res.json(outputBlogs);
    } catch (error) {
        res.status(500).json({ error: "Failed to fetch blogs" });
    }
});


async function getRelatedPublishedBlogs(currentBlog, limit = 3) {
    if (!currentBlog || !currentBlog.slug) return [];
    const sameCat = currentBlog.category
        ? await Blog.find({ slug: { $ne: currentBlog.slug }, status: 'Published', category: currentBlog.category })
            .sort({ date: -1 })
            .limit(limit)
            .select('title slug image category date')
            .lean()
        : [];
    if (sameCat.length >= limit) return sameCat;

    const excludeSlugs = [currentBlog.slug, ...sameCat.map(b => b.slug)];
    const fallback = await Blog.find({ slug: { $nin: excludeSlugs }, status: 'Published' })
        .sort({ date: -1 })
        .limit(limit - sameCat.length)
        .select('title slug image category date')
        .lean();
    return [...sameCat, ...fallback];
}

// 5. Get Single Blog (Public 🌍 - For Reading, with optional ?lang=xx)
app.get('/api/blog/:slug', async (req, res) => {
    try {
        res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        const rawBlog = await Blog.findOne({ slug: req.params.slug }).lean();
        if (rawBlog) {
            const requestedLang = req.query.lang ? normalizeBlogLangCode(req.query.lang) : 'en';
            const [blog, rawRelated, settings] = await Promise.all([
                req.query.lang
                    ? getLocalizedBlogObject(rawBlog, requestedLang, { fullContent: true })
                    : Promise.resolve(rawBlog),
                getRelatedPublishedBlogs(rawBlog, 3),
                getOrCreateSiteSettings().catch(() => null)
            ]);

            const relatedBlogs = (requestedLang !== 'en' && rawRelated.length)
                ? await Promise.all(rawRelated.map(rb => getLocalizedBlogObject(rb, requestedLang, { fullContent: false })))
                : rawRelated;

            if (settings?.hideOwnerName) {
                return res.json({
                    ...blog,
                    title: maskOwnerNameText(blog.title),
                    content: maskOwnerNameText(blog.content),
                    metaTitle: maskOwnerNameText(blog.metaTitle),
                    metaDesc: maskOwnerNameText(blog.metaDesc),
                    tags: maskOwnerNameText(blog.tags),
                    relatedBlogs: relatedBlogs.map(rb => ({ ...rb, title: maskOwnerNameText(rb.title) }))
                });
            }
            res.json({ ...blog, relatedBlogs });
        } else {
            res.status(404).json({ error: "Blog not found" });
        }
    } catch (error) {
        res.status(500).json({ error: "Failed to fetch blog" });
    }
});

// 5b. Increment Blog View Counter (Public 🌍 - debounced per browser session on client)
app.post('/api/blog/:slug/view', async (req, res) => {
    try {
        const cleanSlug = String(req.params.slug || '').trim();
        if (!cleanSlug) return res.status(400).json({ success: false });
        const updated = await Blog.findOneAndUpdate(
            { slug: cleanSlug },
            { $inc: { views: 1 } },
            { new: true, select: 'views' }
        ).lean();
        if (!updated) return res.status(404).json({ success: false });
        res.json({ success: true, views: Number(updated.views || 0) });
    } catch (_err) {
        res.status(500).json({ success: false });
    }
});

function sanitizeBlogCtaHref(rawHref, fallback = '/blog') {
    const clean = String(rawHref || '').trim();
    if (!clean) return fallback;
    if (/^\/(?!\/)[^\s"'<>]*$/.test(clean)) return clean.slice(0, 220);
    if (/^https?:\/\/[^\s"'<>]+$/i.test(clean)) return clean.slice(0, 260);
    return fallback;
}

function extractNormalizedBlogCta(rawCta = null, category = 'General') {
    if (!rawCta || typeof rawCta !== 'object') {
        return {
            ctaMode: 'auto',
            ctaBadge: '',
            ctaHeading: '',
            ctaBody: '',
            ctaBtnLabel: '',
            ctaBtnHref: '',
            ctaShowWa: true
        };
    }
    const cleanHeading = String(rawCta.heading || rawCta.ctaHeading || '').trim().slice(0, 140);
    const cleanBtnLabel = String(rawCta.btnLabel || rawCta.primaryLabel || rawCta.ctaBtnLabel || '').trim().slice(0, 60);
    const cleanBadge = String(rawCta.badge || rawCta.ctaBadge || '').trim().slice(0, 80);
    const cleanBody = String(rawCta.body || rawCta.ctaBody || '').trim().slice(0, 260);
    const fallbackHref = `/blog?category=${encodeURIComponent(category || 'General')}`;
    const cleanHref = sanitizeBlogCtaHref(rawCta.btnHref || rawCta.primaryHref || rawCta.ctaBtnHref, fallbackHref);
    if (cleanHeading && cleanBtnLabel) {
        return {
            ctaMode: 'custom',
            ctaBadge: cleanBadge || `✨ ${String(category || 'Featured').trim()}`,
            ctaHeading: cleanHeading,
            ctaBody: cleanBody || 'Explore verified resources, checklists, and updates tailored to this topic.',
            ctaBtnLabel: cleanBtnLabel,
            ctaBtnHref: cleanHref,
            ctaShowWa: rawCta.showWa !== false && rawCta.ctaShowWa !== false
        };
    }
    return {
        ctaMode: 'auto',
        ctaBadge: '',
        ctaHeading: '',
        ctaBody: '',
        ctaBtnLabel: '',
        ctaBtnHref: '',
        ctaShowWa: true
    };
}

function isAgencyCtaRelevantCategory(category = '') {
    const low = String(category || '').trim().toLowerCase();
    if (!low) return false;
    return /(instagram|social|reels|smm|influencer|creator|web|website|dev|design|ecommerce|e-commerce|ui\/?ux|seo|marketing|ads|ppc|brand|growth|business|startup|agency|freelanc)/.test(low);
}

function resolveDynamicBlogCtaData(blogOrCategory = '', slug = '', settings = null) {
    const isObj = blogOrCategory && typeof blogOrCategory === 'object';
    const blog = isObj ? blogOrCategory : { category: String(blogOrCategory || 'General'), slug: String(slug || '') };
    const cleanCat = String(blog.category || 'General').trim() || 'General';
    const cleanSlug = String(blog.slug || slug || '').trim();
    const titleLow = String(blog.title || '').toLowerCase();
    const low = cleanCat.toLowerCase();
    const useCustomBrand = Boolean(settings && settings.blogBrandingEnabled);
    const brandName = useCustomBrand ? (String(settings?.blogBrandName || 'Our Team').trim() || 'Our Team') : 'VibeSphere Media';
    const mode = String(blog.ctaMode || 'auto').trim().toLowerCase();

    if (mode === 'none') return null;

    if (mode === 'custom' && String(blog.ctaHeading || '').trim() && String(blog.ctaBtnLabel || '').trim()) {
        const customHref = sanitizeBlogCtaHref(blog.ctaBtnHref, `/blog?category=${encodeURIComponent(cleanCat)}`);
        const showWa = blog.ctaShowWa !== false;
        return {
            badge: String(blog.ctaBadge || `✨ ${cleanCat}`).trim(),
            heading: String(blog.ctaHeading).trim(),
            body: String(blog.ctaBody || 'Explore verified guides, next steps, and updates curated for this topic.').trim(),
            primaryLabel: String(blog.ctaBtnLabel).trim(),
            primaryHref: customHref,
            showWa,
            ctaType: 'custom',
            waMessage: `Hi ${brandName}! I just read "${cleanSlug ? `/blog/${cleanSlug}` : cleanCat}" and want more info.`,
            slug: cleanSlug
        };
    }

    const catHref = `/blog?category=${encodeURIComponent(cleanCat)}`;

    if (/(college|university|exam|campus|admission|result|syllabus|semester|bpt|mbbs|btech|student|education)/.test(low)
        || /\b(exam|reschedule|date\s*sheet|admit\s*card|university|college|semester|syllabus|result|bpt|ccsu)\b/i.test(titleLow)) {
        return {
            badge: '🎓 Exam & Campus Alerts',
            heading: 'Stay Updated on Latest College & Exam Notices',
            body: `Browse all verified ${cleanCat} updates, date-sheet alerts, and student guides in one place.`,
            primaryLabel: `More ${cleanCat} →`,
            primaryHref: catHref,
            showWa: true,
            ctaType: 'education_updates',
            waMessage: `Hi ${brandName}! I read "${blog.title || cleanCat}" and want more college/exam updates.`,
            slug: cleanSlug
        };
    }

    if (/(career|job|jobs|interview|resume|placement|intern|skill)/.test(low)) {
        return {
            badge: '💼 Career & Skill Playbooks',
            heading: 'Looking for More Career & Placement Guides?',
            body: 'Explore practical interview prep, portfolio checklists, and job-ready growth strategies.',
            primaryLabel: `Browse ${cleanCat} →`,
            primaryHref: catHref,
            showWa: true,
            ctaType: 'career_guides',
            waMessage: `Hi ${brandName}! I just read "${blog.title || cleanCat}" and have a career question.`,
            slug: cleanSlug
        };
    }

    if (/(instagram|social|reels|smm|influencer|creator)/.test(low)) {
        if (useCustomBrand) {
            return {
                badge: '📱 Creator & Social Playbooks',
                heading: `Explore More ${cleanCat} Guides`,
                body: 'Read actionable content, algorithm, and audience growth playbooks curated for creators.',
                primaryLabel: `More ${cleanCat} →`,
                primaryHref: catHref,
                showWa: false,
                ctaType: 'category_articles',
                waMessage: '',
                slug: cleanSlug
            };
        }
        return {
            badge: '📱 Instagram & Social Growth',
            heading: 'Grow Your Instagram & Social Reach Faster',
            body: 'Get real organic engagement, content systems, and instant SMM momentum built for creators & brands.',
            primaryLabel: 'Boost Socials (VibeSMM) →',
            primaryHref: '/vibesmm',
            showWa: true,
            ctaType: 'smm',
            waMessage: `Hi ${brandName}! I just read "${cleanSlug ? `/blog/${cleanSlug}` : cleanCat}" and want help growing my socials.`,
            slug: cleanSlug
        };
    }

    if (/(web|website|dev|design|ecommerce|e-commerce|ui\/?ux)/.test(low)) {
        if (useCustomBrand) {
            return {
                badge: '💻 Web & Engineering Guides',
                heading: `Dive Deeper Into ${cleanCat}`,
                body: 'Discover practical architecture tips, speed optimizations, and modern web tutorials.',
                primaryLabel: `More ${cleanCat} →`,
                primaryHref: catHref,
                showWa: false,
                ctaType: 'category_articles',
                waMessage: '',
                slug: cleanSlug
            };
        }
        return {
            badge: '💻 High-Speed Web Engineering',
            heading: 'Need a Fast, SEO-Ready Website That Converts?',
            body: 'We build blazing-fast custom websites, landing pages, and e-commerce stores engineered to rank on Google.',
            primaryLabel: 'See Web & Tech Services →',
            primaryHref: '/services',
            showWa: true,
            ctaType: 'web',
            waMessage: `Hi ${brandName}! I just read "${cleanSlug ? `/blog/${cleanSlug}` : cleanCat}" and want help building a fast website.`,
            slug: cleanSlug
        };
    }

    if (/(seo|marketing|ads|ppc|brand|growth|business|startup|agency|freelanc)/.test(low)) {
        if (useCustomBrand) {
            return {
                badge: '📈 Strategy & Growth Insights',
                heading: `Explore More ${cleanCat} Articles`,
                body: 'Find step-by-step frameworks, benchmarks, and practical insights tailored to this topic.',
                primaryLabel: `More ${cleanCat} →`,
                primaryHref: catHref,
                showWa: false,
                ctaType: 'category_articles',
                waMessage: '',
                slug: cleanSlug
            };
        }
        return {
            badge: '📈 SEO & Performance Marketing',
            heading: 'Get a Free 15-Min SEO & Growth Audit for Your Brand',
            body: 'Let our strategists review your funnel, keywords, and ad creatives with an actionable 30-day roadmap.',
            primaryLabel: 'Book Free Audit →',
            primaryHref: '/contact',
            showWa: true,
            ctaType: 'seo_audit',
            waMessage: `Hi ${brandName}! I just read "${cleanSlug ? `/blog/${cleanSlug}` : cleanCat}" and want help growing my brand.`,
            slug: cleanSlug
        };
    }

    if (/(tech|ai|software|gadget|cyber)/.test(low)) {
        return {
            badge: '⚡ Tech & AI Briefings',
            heading: `Stay Ahead With Latest ${cleanCat}`,
            body: 'Explore breakdowns of new tools, AI workflows, and major product updates curated for builders.',
            primaryLabel: `Explore ${cleanCat} →`,
            primaryHref: catHref,
            showWa: true,
            ctaType: 'tech_briefings',
            waMessage: `Hi ${brandName}! I just read "${blog.title || cleanCat}" and want to discuss a tech project.`,
            slug: cleanSlug
        };
    }

    return {
        badge: `✨ ${cleanCat}`,
        heading: `Explore More Guides in ${cleanCat}`,
        body: `Discover more verified articles, updates, and practical breakdowns published under ${cleanCat}.`,
        primaryLabel: `Browse ${cleanCat} →`,
        primaryHref: catHref,
        showWa: true,
        ctaType: 'category_explore',
        waMessage: `Hi ${brandName}! I just read "${blog.title || cleanCat}" on your blog.`,
        slug: cleanSlug
    };
}

function buildBlogLeadCtaHtml(blogOrCategory = '', slug = '', settings = null) {
    const cta = resolveDynamicBlogCtaData(blogOrCategory, slug, settings);
    if (!cta) return '';
    const waText = encodeURIComponent(cta.waMessage || 'Hi! I have a question about your blog article.');
    const waBtnHtml = cta.showWa
        ? `<a class="blog-cta-btn-wa" href="https://wa.me/918302485826?text=${waText}" target="_blank" rel="noopener" data-ga-cta="whatsapp_blog_cta" data-ga-slug="${escapeHtmlAttr(cta.slug)}"><i class="ri-whatsapp-line"></i> Chat on WhatsApp</a>`
        : '';
    return `
        <div class="blog-cta-badge">${escapeHtmlAttr(cta.badge)}</div>
        <h3 class="blog-cta-title">${escapeHtmlAttr(cta.heading)}</h3>
        <p class="blog-cta-desc">${escapeHtmlAttr(cta.body)}</p>
        <div class="blog-cta-actions">
            <a class="blog-cta-btn-primary" href="${escapeHtmlAttr(cta.primaryHref)}" data-ga-cta="${escapeHtmlAttr(cta.ctaType)}" data-ga-slug="${escapeHtmlAttr(cta.slug)}">${escapeHtmlAttr(cta.primaryLabel)}</a>
            ${waBtnHtml}
        </div>
    `.trim();
}

function renderSsrSingleBlogHtml(req, templateHtml, blog, relatedBlogs = [], settings = null, activeLang = 'en') {
    const origin = resolvePublicSiteOrigin(req);
    const hideOwner = Boolean(settings?.hideOwnerName);
    const maskText = (val) => hideOwner ? maskOwnerNameText(String(val || '')) : String(val || '');

    const rawTitle = maskText(blog.title || blog.titleHinglish || blog.titleHindi || 'Untitled Post');
    const rawContentRaw = maskText(blog.content || blog.contentHinglish || blog.contentHindi || '');
    const { htmlWithIds: rawContent, tocItems, faqEntities } = buildBlogTocAndFaqSchema(rawContentRaw);
    const bodyTextOnly = rawContent.replace(/<[^>]*>?/gm, ' ').replace(/\s+/g, ' ').trim();
    const wordCount = bodyTextOnly ? bodyTextOnly.split(' ').length : 0;
    const readMinutes = Math.max(1, Math.ceil(wordCount / 200));
    const plainDesc = String(maskText(blog.metaDesc) || bodyTextOnly.slice(0, 155));
    const seoTitle = String(maskText(blog.metaTitle) || rawTitle).trim();
    const cleanCategory = String(blog.category || 'General').trim() || 'General';
    const keywords = String(maskText(blog.tags) || `${cleanCategory}, Guide`).trim();

    const useCustomBrand = Boolean(settings?.blogBrandingEnabled);
    const brandName = useCustomBrand ? (String(settings.blogBrandName || 'stublogs').trim() || 'stublogs') : 'VibeSphere Media';
    const authorName = useCustomBrand ? (String(settings.blogAuthorName || 'StuBlogs Team').trim() || 'StuBlogs Team') : 'VibeSphere Team';
    const avatarLetter = authorName.charAt(0).toUpperCase() || 'S';

    const canonicalUrl = `${origin}/blog/${encodeURIComponent(blog.slug)}`;
    const ogImageUrl = blog.image && /^https?:\/\//i.test(blog.image) ? blog.image : `${origin}/logo.webp`;
    const dateIso = (() => {
        try { return new Date(blog.date || Date.now()).toISOString(); } catch (_e) { return new Date().toISOString(); }
    })();
    const dateHuman = (() => {
        try {
            const d = new Date(blog.date || Date.now());
            const dPart = d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
            const tPart = d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' });
            return `${dPart} • ${tPart}`;
        } catch (_e) { return 'Recent'; }
    })();

    const blogPostingSchema = {
        '@type': 'BlogPosting',
        headline: rawTitle,
        description: plainDesc,
        image: ogImageUrl,
        datePublished: dateIso,
        dateModified: (() => { try { return new Date(blog.updatedAt || blog.date || Date.now()).toISOString(); } catch (_e) { return dateIso; } })(),
        author: { '@type': 'Organization', name: authorName, url: origin },
        publisher: {
            '@type': 'Organization',
            name: brandName,
            logo: { '@type': 'ImageObject', url: `${origin}/logo.webp` }
        },
        mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl }
    };
    const breadcrumbSchema = {
        '@type': 'BreadcrumbList',
        itemListElement: [
            { '@type': 'ListItem', position: 1, name: 'Home', item: `${origin}/` },
            { '@type': 'ListItem', position: 2, name: 'Blog', item: `${origin}/blog` },
            { '@type': 'ListItem', position: 3, name: cleanCategory, item: `${origin}/blog?category=${encodeURIComponent(cleanCategory)}` },
            { '@type': 'ListItem', position: 4, name: rawTitle, item: canonicalUrl }
        ]
    };
    const graphItems = [blogPostingSchema, breadcrumbSchema];
    if (faqEntities.length >= 2) {
        graphItems.push({ '@type': 'FAQPage', mainEntity: faqEntities });
    }
    const jsonLdObj = { '@context': 'https://schema.org', '@graph': graphItems };
    const jsonLdStr = JSON.stringify(jsonLdObj, null, 2).replace(/<\/script>/gi, '<\\/script>');

    const breadcrumbHtml = [
        `<a href="/">Home</a>`,
        `<span class="bc-sep">/</span>`,
        `<a href="/blog">Blog</a>`,
        `<span class="bc-sep">/</span>`,
        `<a href="/blog?category=${encodeURIComponent(cleanCategory)}">${escapeHtmlAttr(cleanCategory)}</a>`,
        `<span class="bc-sep">/</span>`,
        `<span class="bc-current">${escapeHtmlAttr(rawTitle)}</span>`
    ].join('');

    const leadCtaInnerHtml = buildBlogLeadCtaHtml({ ...blog, title: rawTitle, category: cleanCategory }, blog.slug, settings);

    const tocHtml = tocItems.length >= 3
        ? `<div class="blog-toc-title"><i class="ri-list-ordered"></i> ${activeLang === 'hi' ? 'विषय सूची (Table of Contents)' : 'Table of Contents'}</div><ol class="blog-toc-list">${tocItems.map((it) => `<li><a href="#${escapeHtmlAttr(it.id)}">${escapeHtmlAttr(it.text)}</a></li>`).join('')}</ol>`
        : '';

    const relatedHtml = Array.isArray(relatedBlogs) && relatedBlogs.length
        ? `<h3 class="related-blogs-heading">${activeLang === 'hi' ? 'संबंधित ब्लॉग (और पढ़ें)' : 'Related Articles'}</h3><div class="related-blogs-grid">${relatedBlogs.map((item) => {
            const rTitle = maskText(item.title);
            const rSuffix = activeLang && activeLang !== 'en' ? `?lang=${encodeURIComponent(activeLang)}` : '';
            return `<a class="related-blog-card" href="/blog/${encodeURIComponent(item.slug)}${rSuffix}">${item.image ? `<img class="related-blog-thumb" src="${escapeHtmlAttr(item.image)}" alt="${escapeHtmlAttr(rTitle)}" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.display=\'none\'">` : ''}<div class="related-blog-body"><span class="related-blog-cat">${escapeHtmlAttr(item.category || 'Article')}</span><div class="related-blog-title">${escapeHtmlAttr(rTitle)}</div></div></a>`;
        }).join('')}</div>`
        : '';

    let html = String(templateHtml || '');
    html = html
        .replace(/<html lang="en">/, `<html lang="${escapeHtmlAttr(activeLang || 'en')}">`)
        .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtmlAttr(seoTitle)} | ${escapeHtmlAttr(brandName)}</title>`)
        .replace(/<meta name="description" id="meta-desc"[\s\S]*?content="[^"]*">/i, `<meta name="description" id="meta-desc" content="${escapeHtmlAttr(plainDesc)}">`)
        .replace(/<meta name="keywords"[\s\S]*?content="[^"]*">/i, `<meta name="keywords" content="${escapeHtmlAttr(keywords)}">`)
        .replace(/<meta name="author" id="meta-author" content="[^"]*">/i, `<meta name="author" id="meta-author" content="${escapeHtmlAttr(authorName)}">`)
        .replace(/<link rel="canonical" id="canonicalLink" href="[^"]*">/i, `<link rel="canonical" id="canonicalLink" href="${escapeHtmlAttr(canonicalUrl)}">`)
        .replace(/<meta property="og:title" id="og-title" content="[^"]*">/i, `<meta property="og:title" id="og-title" content="${escapeHtmlAttr(seoTitle)}">`)
        .replace(/<meta property="og:description" id="og-desc"[\s\S]*?content="[^"]*">/i, `<meta property="og:description" id="og-desc" content="${escapeHtmlAttr(plainDesc)}">`)
        .replace(/<meta property="og:url" id="og-url" content="[^"]*">/i, `<meta property="og:url" id="og-url" content="${escapeHtmlAttr(canonicalUrl)}">`)
        .replace(/<meta property="og:image" id="og-image" content="[^"]*">/i, `<meta property="og:image" id="og-image" content="${escapeHtmlAttr(ogImageUrl)}">`)
        .replace(/<meta property="og:site_name" id="og-site-name" content="[^"]*">/i, `<meta property="og:site_name" id="og-site-name" content="${escapeHtmlAttr(brandName)}">`)
        .replace(/<meta name="twitter:title" id="tw-title" content="[^"]*">/i, `<meta name="twitter:title" id="tw-title" content="${escapeHtmlAttr(seoTitle)}">`)
        .replace(/<meta name="twitter:description" id="tw-desc" content="[^"]*">/i, `<meta name="twitter:description" id="tw-desc" content="${escapeHtmlAttr(plainDesc)}">`)
        .replace(/<meta name="twitter:image" id="tw-image" content="[^"]*">/i, `<meta name="twitter:image" id="tw-image" content="${escapeHtmlAttr(ogImageUrl)}">`)
        .replace(/<script id="blogJsonLd" type="application\/ld\+json">[\s\S]*?<\/script>/i, `<script id="blogJsonLd" type="application/ld+json">\n${jsonLdStr}\n</script>`)
        .replace(/<body>/i, `<body data-ssr-slug="${escapeHtmlAttr(blog.slug)}" data-ssr-lang="${escapeHtmlAttr(activeLang)}" data-ssr-category="${escapeHtmlAttr(cleanCategory)}">`)
        .replace(/<div id="loading" class="loader" style="padding: 10px 0;"><\/div>/i, `<div id="loading" class="loader" style="display: none; padding: 10px 0;"></div>`)
        .replace(/<div id="blogContent" style="display: none;">/i, `<div id="blogContent" style="display: block;">`)
        .replace(/<span id="blogTopBrand"([^>]*)>[\s\S]*?<\/span>/i, `<span id="blogTopBrand"$1>${escapeHtmlAttr(brandName)}</span>`)
        .replace(/<nav id="blogBreadcrumbNav" class="blog-breadcrumb" aria-label="Breadcrumb"><\/nav>/i, `<nav id="blogBreadcrumbNav" class="blog-breadcrumb" aria-label="Breadcrumb">${breadcrumbHtml}</nav>`)
        .replace(/<img id="bImg" class="featured-img" src="" referrerpolicy="no-referrer" alt="Blog Cover"/i,
            blog.image
                ? `<img id="bImg" class="featured-img" src="${escapeHtmlAttr(blog.image)}" referrerpolicy="no-referrer" alt="${escapeHtmlAttr(rawTitle)}"`
                : `<img id="bImg" class="featured-img" src="" referrerpolicy="no-referrer" alt="Blog Cover" style="display:none;"`)
        .replace(/<h1 id="bTitle">Loading Title\.\.\.<\/h1>/i, `<h1 id="bTitle">${escapeHtmlAttr(rawTitle)}</h1>`)
        .replace(/<div class="author-avatar" id="blogAuthorAvatar">V<\/div>/i, `<div class="author-avatar" id="blogAuthorAvatar">${escapeHtmlAttr(avatarLetter)}</div>`)
        .replace(/<p id="blogAuthorName">VibeSphere Team<\/p>/i, `<p id="blogAuthorName">${escapeHtmlAttr(authorName)}</p>`)
        .replace(/<span id="bDate">Loading Date\.\.\.<\/span>/i, `<span id="bDate">Published on ${escapeHtmlAttr(dateHuman)}</span>`)
        .replace(/<span id="bReadTime" class="read-time-pill" style="display:none;"><\/span>/i, `<span id="bReadTime" class="read-time-pill">⏱️ ${readMinutes} min read</span>`)
        .replace(/<nav id="blogTocBox" class="blog-toc-box" style="display: none;"><\/nav>/i,
            tocHtml
                ? `<nav id="blogTocBox" class="blog-toc-box" style="display: block;">${tocHtml}</nav>`
                : `<nav id="blogTocBox" class="blog-toc-box" style="display: none;"></nav>`)
        .replace(/<div id="bContent" class="content-body"><\/div>/i, `<div id="bContent" class="content-body">${rawContent}</div>`)
        .replace(/<aside id="blogLeadCtaCard" class="blog-lead-cta-card" style="display: none;"><\/aside>/i,
            leadCtaInnerHtml
                ? `<aside id="blogLeadCtaCard" class="blog-lead-cta-card" style="display: block;">${leadCtaInnerHtml}</aside>`
                : `<aside id="blogLeadCtaCard" class="blog-lead-cta-card" style="display: none;"></aside>`)
        .replace(/<section id="relatedBlogsSection" class="related-blogs-section" style="display: none;"><\/section>/i,
            relatedHtml
                ? `<section id="relatedBlogsSection" class="related-blogs-section" style="display: block;">${relatedHtml}</section>`
                : `<section id="relatedBlogsSection" class="related-blogs-section" style="display: none;"></section>`)
        .replace(/<h2 id="blogFooterBrand"([^>]*)>[\s\S]*?<\/h2>/i, `<h2 id="blogFooterBrand"$1>${escapeHtmlAttr(brandName)}</h2>`)
        .replace(/<p id="blogFooterCopy"([^>]*)>[\s\S]*?<\/p>/i, `<p id="blogFooterCopy"$1>&copy; 2026 ${escapeHtmlAttr(brandName)}. All rights reserved.</p>`);

    return html;
}

// 6. Serve Single Blog Page (Server-Side Rendered SEO + Schema + Related Internal Links)
app.get('/blog/:slug', async (req, res) => {
    try {
        res.set('Cache-Control', 'no-store, no-cache, must-revalidate');
        const templatePath = path.join(__dirname, 'public', 'read-blog.html');
        let templateHtml = fs.readFileSync(templatePath, 'utf8');

        const rawBlog = await Blog.findOne({ slug: req.params.slug }).lean();
        if (!rawBlog) {
            templateHtml = templateHtml
                .replace(/<title>[\s\S]*?<\/title>/i, '<title>Blog Not Found</title>')
                .replace(/<meta name="robots" id="meta-robots" content="[^"]*">/i, '<meta name="robots" id="meta-robots" content="noindex, nofollow">');
            return res.status(404).type('html').send(templateHtml);
        }

        const requestedLang = req.query.lang ? normalizeBlogLangCode(req.query.lang) : 'en';
        const [blog, rawRelated, settings] = await Promise.all([
            requestedLang !== 'en'
                ? getLocalizedBlogObject(rawBlog, requestedLang, { fullContent: true })
                : Promise.resolve(rawBlog),
            getRelatedPublishedBlogs(rawBlog, 3),
            getOrCreateSiteSettings().catch(() => null)
        ]);

        const relatedBlogs = (requestedLang !== 'en' && rawRelated.length)
            ? await Promise.all(rawRelated.map(rb => getLocalizedBlogObject(rb, requestedLang, { fullContent: false })))
            : rawRelated;

        const ssrHtml = renderSsrSingleBlogHtml(req, templateHtml, blog, relatedBlogs, settings, requestedLang);
        res.type('html').send(ssrHtml);
    } catch (err) {
        console.error('SSR single blog error:', err.message);
        res.sendFile(path.join(__dirname, 'public', 'read-blog.html'));
    }
});

// ==========================================
// ⭐ REVIEW & AUTH APIs
// ==========================================

// Delete Review API (Admin Only 🔒)
app.delete('/api/admin/delete-review/:id', checkAuth, async (req, res) => {
    try {
        await Review.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: "Review Deleted Successfully!" });
    } catch (err) {
        res.status(500).json({ success: false, error: "Failed to delete review" });
    }
});

// Google Login API (Public 🌍)
app.post('/api/auth/google', async (req, res) => {
    try {
        const { token } = req.body;

        // Google se verify karo ki token asli hai
        const ticket = await googleClient.verifyIdToken({
            idToken: token,
            audience: GOOGLE_CLIENT_ID,
        });
        const { name, email, picture, sub } = ticket.getPayload();

        // Check karo user pehle se hai kya?
        let user = await User.findOne({ email });

        if (!user) {
            // Naya user banao
            user = new User({ name, email, picture, googleId: sub });
            await user.save();
        }

        // Auto-link any past guest orders matching this email or phone
        try {
            const orConditions = [{ email: new RegExp(`^${user.email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') }];
            const cleanPhone = user.phone ? String(user.phone).replace(/\D/g, '') : '';
            if (cleanPhone.length >= 10 && !isDummyPhoneNumber(cleanPhone)) {
                orConditions.push({ phone: new RegExp(`${cleanPhone.slice(-10)}$`) });
            }
            await Order.updateMany(
                { userId: null, $or: orConditions },
                { $set: { userId: user._id } }
            );
        } catch (_linkErr) {
            console.error("Google auth order auto-link error:", _linkErr);
        }

        // Create JWT Token
        const jwtToken = jwt.sign({
            email: user.email,
            role: 'Client',
            name: user.name
        }, process.env.JWT_SECRET, { expiresIn: '7d' });

        res.cookie('token', jwtToken, {
            httpOnly: true,
            secure: process.env.NODE_ENV === 'production',
            sameSite: 'Strict',
            maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
        });

        // Login Success
        res.json({ success: true, message: "Google account connected" });

    } catch (e) {
        console.error("Google Auth Error:", e);
        res.status(500).json({ success: false, error: "Google Auth Failed" });
    }
});
// ==========================================
// 👮‍♂️ ADMIN: STAFF MANAGEMENT APIs
// ==========================================

app.get('/api/admin/dashboard-summary', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const todayDateString = getISTDateString(0);
        const [totalStaff, presentToday, onlineNow, pendingApprovals, pendingLeaves] = await Promise.all([
            Staff.countDocuments({}),
            Attendance.countDocuments({ dateString: todayDateString, status: 'Present' }),
            Staff.countDocuments({ isOnline: true }),
            DocumentApproval.countDocuments({ approvalStatus: 'Pending_Approval' }),
            Leave.countDocuments({ status: 'Pending' })
        ]);

        res.json({
            success: true,
            stats: {
                totalStaff,
                presentToday,
                onlineNow,
                pendingApprovals,
                pendingLeaves
            }
        });
    } catch (e) {
        console.error('Admin dashboard summary error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to fetch dashboard summary.' });
    }
});

app.get('/api/admin/staff-directory', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const search = String(req.query.search || '').trim();
        const status = String(req.query.status || 'all').toLowerCase();
        const page = parsePositiveInt(req.query.page, 1);
        const limit = Math.min(parsePositiveInt(req.query.limit, 8), 50);
        const query = {};

        if (status === 'active') query.isOnline = true;
        if (status === 'inactive') query.isOnline = false;
        if (search) {
            const regex = new RegExp(escapeRegex(search), 'i');
            query.$or = [{ name: regex }, { email: regex }, { empId: regex }];
        }

        const projection = 'name email role empId isOnline isMuted monthlyTarget joiningDate profilePhoto whatsappNumber notificationPreferences';

        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const todayEnd = new Date(today);
        todayEnd.setHours(23, 59, 59, 999);

        // ⚡ Optimized: only fetch leaves where today falls within the approved window
        const approvedLeaves = await Leave.find({
            status: 'Approved',
            dateFrom: { $lte: todayEnd },
            dateTo: { $gte: today }
        })
            .select('staffEmail dateFrom dateTo')
            .lean();

        const leaveByEmail = new Map();
        approvedLeaves.forEach((leave) => {
            leaveByEmail.set(leave.staffEmail, {
                isOnLeave: true,
                dateFrom: leave.dateFrom,
                dateTo: leave.dateTo
            });
        });

        const enrichStaff = (staffList) => staffList.map((staff) => {
            const leaveInfo = leaveByEmail.get(staff.email) || {};
            return {
                ...staff,
                isOnLeave: Boolean(leaveInfo.isOnLeave),
                leaveDateFrom: leaveInfo.dateFrom || '',
                leaveDateTo: leaveInfo.dateTo || ''
            };
        });

        if (String(req.query.all || '') === '1') {
            const staff = await Staff.find(query).select(projection).sort({ name: 1 }).lean();
            return res.json({ success: true, staff: enrichStaff(staff) });
        }

        const total = await Staff.countDocuments(query);
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const safePage = Math.min(page, totalPages);
        const staff = await Staff.find(query)
            .select(projection)
            .sort({ name: 1 })
            .skip((safePage - 1) * limit)
            .limit(limit)
            .lean();

        res.json({
            success: true,
            staff: enrichStaff(staff),
            pagination: {
                page: safePage,
                limit,
                total,
                totalPages
            }
        });
    } catch (e) {
        console.error('Admin staff directory error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to fetch staff directory.' });
    }
});

app.get('/api/admin/staff-list', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const staff = await Staff.find({}, 'name email role')
            .sort({ name: 1, email: 1 })
            .lean();

        res.json({ success: true, staff });
    } catch (e) {
        console.error('Admin staff list error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to fetch staff list.' });
    }
});

function parseFinanceMoney(value) {
    const numeric = parseFloat(String(value || '').replace(/[^0-9.]/g, ''));
    return Number.isFinite(numeric) ? numeric : 0;
}

function resolveFinanceOrderAmount(order) {
    if (!order) return 0;
    const candidates = [order.finalAmount, order.orderAmount, order.amount, order.value, order.price];
    for (const c of candidates) {
        const num = parseFinanceMoney(c);
        if (num > 0) return num;
    }
    return 0;
}

function getFinanceNetOrderRevenue(order) {
    if (!order) return 0;
    const payStatusLower = String(order.paymentStatus || '').trim().toLowerCase();
    const isPartiallyPaid = ['partially paid', 'balance verification'].includes(payStatusLower) && Number(order.paidAmount || 0) > 0;
    if (!isPartiallyPaid && !isOrderPaymentPaid(order.paymentStatus)) return 0;
    const workLower = String(order.workStatus || order.status || '').trim().toLowerCase();
    if (['cancelled', 'canceled', 'refunded'].includes(workLower)) return 0;
    const gross = isPartiallyPaid ? Number(order.paidAmount || 0) : resolveFinanceOrderAmount(order);
    if (gross <= 0) return 0;
    if (String(order.refundStatus || '').toLowerCase() === 'refunded' || order.partialRefundCredited) {
        if (workLower === 'partial' && Number(order.partialRefundAmount || 0) > 0) {
            return Math.max(0, Number((gross - Number(order.partialRefundAmount || 0)).toFixed(2)));
        }
        return 0;
    }
    return gross;
}

async function buildFinanceDashboardPayload({ year, month }) {
    const now = new Date();
    const selectedYear = parsePositiveInt(year, now.getFullYear());
    const selectedMonthRaw = String(month || 'all').toLowerCase();
    const selectedMonth = selectedMonthRaw === 'all' ? 0 : parsePositiveInt(selectedMonthRaw, 0);

    const [orders, staffRows, paidPayouts, expenses, financeTransactions] = await Promise.all([
        Order.find({ orderType: { $ne: 'wallet_topup' } }, 'orderId orderType customerName package orderAmount finalAmount amount value price paidAmount totalProjectAmount remainingAmount paymentStatus workStatus status refundStatus partialRefundAmount partialRefundCredited createdAt date').lean(),
        Staff.find({}, 'pendingPayout').lean(),
        Payout.find({ status: 'Paid' }).lean(),
        Expense.find().lean(),
        FinancialTransaction.find().sort({ date: -1 }).lean()
    ]);

    const financeTransactionByPayoutId = new Set(
        financeTransactions
            .filter((transaction) => transaction.payoutRequestId)
            .map((transaction) => String(transaction.payoutRequestId))
    );
    const financeTransactionByExpenseId = new Set(
        financeTransactions
            .filter((transaction) => transaction.expenseId)
            .map((transaction) => String(transaction.expenseId))
    );
    const ledgerTransactions = [...financeTransactions];

    paidPayouts.forEach((payout) => {
        const payoutId = String(payout._id);
        if (payout.financeTransactionId || financeTransactionByPayoutId.has(payoutId)) return;
        ledgerTransactions.push({
            _id: `legacy-payout-${payoutId}`,
            title: `Salary payout - ${payout.staffName || payout.staffEmail || 'Staff'}`,
            amount: Number(payout.amount || 0),
            type: 'SALARY',
            kind: 'debit',
            category: 'Payout Approval',
            source: 'LEGACY_PAYOUT',
            meta: 'Approved payout request',
            notes: `Legacy salary payout from request ${payoutId}`,
            staffName: payout.staffName || '',
            staffEmail: payout.staffEmail || '',
            staffEmpId: payout.staffEmpId || '',
            payoutRequestId: payout._id,
            date: payout.date
        });
    });

    expenses.forEach((expense) => {
        const expenseId = String(expense._id);
        if (expense.financeTransactionId || financeTransactionByExpenseId.has(expenseId)) return;
        ledgerTransactions.push({
            _id: `legacy-expense-${expenseId}`,
            title: expense.title || 'Expense',
            amount: Number(expense.amount || 0),
            type: 'EXPENSE',
            kind: 'debit',
            category: expense.category || 'General',
            source: 'LEGACY_EXPENSE',
            meta: expense.category || 'General',
            notes: `Legacy expense entry for ${expense.title || 'Expense'}`,
            expenseId: expense._id,
            date: expense.date
        });
    });

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const chartBuckets = [];
    const bucketMap = new Map();

    const getOrderRecordDate = (order) => {
        const d = order?.createdAt ? new Date(order.createdAt) : (order?.date ? new Date(order.date) : null);
        return (d && !Number.isNaN(d.getTime())) ? d : null;
    };
    const getLedgerRecordDate = (tx) => {
        const d = tx?.date ? new Date(tx.date) : null;
        return (d && !Number.isNaN(d.getTime())) ? d : null;
    };
    const matchesSelectedPeriod = (dateObj) => {
        if (!dateObj) return false;
        if (dateObj.getFullYear() !== selectedYear) return false;
        if (selectedMonth > 0 && (dateObj.getMonth() + 1) !== selectedMonth) return false;
        return true;
    };

    if (selectedMonth > 0 && selectedMonth <= 12) {
        const shortMonth = monthNames[selectedMonth - 1];
        const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
        const weekRanges = [
            { key: 'W1', label: `1-7 ${shortMonth}` },
            { key: 'W2', label: `8-14 ${shortMonth}` },
            { key: 'W3', label: `15-21 ${shortMonth}` },
            { key: 'W4', label: `22-${daysInMonth} ${shortMonth}` }
        ];
        weekRanges.forEach((w) => {
            const bucket = { key: `${selectedYear}-${selectedMonth}-${w.key}`, label: w.label, revenue: 0, expenses: 0, salaryPayouts: 0 };
            chartBuckets.push(bucket);
            bucketMap.set(w.key, bucket);
        });
    } else {
        Array.from({ length: 12 }, (_, index) => index).forEach((monthIndex) => {
            const key = `${selectedYear}-${String(monthIndex + 1).padStart(2, '0')}`;
            const bucket = {
                key,
                label: `${monthNames[monthIndex]} ${String(selectedYear).slice(-2)}`,
                revenue: 0,
                expenses: 0,
                salaryPayouts: 0
            };
            chartBuckets.push(bucket);
            bucketMap.set(key, bucket);
        });
    }

    const resolveChartBucket = (dateObj) => {
        if (!matchesSelectedPeriod(dateObj)) return null;
        if (selectedMonth > 0 && selectedMonth <= 12) {
            const day = dateObj.getDate();
            const wKey = day <= 7 ? 'W1' : (day <= 14 ? 'W2' : (day <= 21 ? 'W3' : 'W4'));
            return bucketMap.get(wKey) || null;
        }
        const mKey = `${dateObj.getFullYear()}-${String(dateObj.getMonth() + 1).padStart(2, '0')}`;
        return bucketMap.get(mKey) || null;
    };

    const paidOrders = orders.filter((order) => getFinanceNetOrderRevenue(order) > 0 && matchesSelectedPeriod(getOrderRecordDate(order)));
    const filteredLedgerTransactions = ledgerTransactions.filter((tx) => matchesSelectedPeriod(getLedgerRecordDate(tx)));

    const totalRevenue = paidOrders.reduce((sum, order) => sum + getFinanceNetOrderRevenue(order), 0);
    const totalSalaryPaid = filteredLedgerTransactions
        .filter((transaction) => transaction.type === 'SALARY')
        .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
    const totalExpenses = filteredLedgerTransactions
        .filter((transaction) => transaction.type === 'EXPENSE')
        .reduce((sum, transaction) => sum + Number(transaction.amount || 0), 0);
    const pendingSalary = staffRows.reduce((sum, staff) => sum + (Number(staff.pendingPayout) || 0), 0);

    paidOrders.forEach((order) => {
        const bucket = resolveChartBucket(getOrderRecordDate(order));
        if (bucket) bucket.revenue += getFinanceNetOrderRevenue(order);
    });

    filteredLedgerTransactions.forEach((transaction) => {
        const bucket = resolveChartBucket(getLedgerRecordDate(transaction));
        if (!bucket) return;
        const amount = Number(transaction.amount || 0);
        if (transaction.type === 'SALARY') {
            bucket.salaryPayouts += amount;
        } else if (transaction.type === 'EXPENSE') {
            bucket.expenses += amount;
        }
    });

    const transactions = [
        ...paidOrders.map((order) => ({
            id: `order-${order._id}`,
            kind: 'credit',
            type: 'INCOME',
            expenseId: '',
            title: order.package || order.orderId || 'Order Revenue',
            subtitle: `${order.customerName || 'Client'}${order.orderId ? ` • ${order.orderId}` : ''}`,
            amount: getFinanceNetOrderRevenue(order),
            date: getOrderRecordDate(order),
            meta: `${order.paymentStatus || 'Paid'} • ${order.workStatus || order.status || 'Active'}`
        })),
        ...filteredLedgerTransactions.map((transaction) => ({
            id: `finance-${transaction._id}`,
            kind: transaction.kind || 'debit',
            type: transaction.type,
            expenseId: transaction.expenseId ? String(transaction.expenseId) : '',
            title: transaction.title || (transaction.type === 'SALARY' ? 'Salary Payout' : 'Expense'),
            subtitle: transaction.staffName
                ? `${transaction.staffName}${transaction.staffEmpId ? ` • ${transaction.staffEmpId}` : ''}`
                : (transaction.category || transaction.notes || ''),
            amount: Number(transaction.amount || 0),
            date: getLedgerRecordDate(transaction),
            meta: transaction.type === 'SALARY'
                ? `Salary • ${transaction.meta || 'Payout Approved'}`
                : (transaction.category || transaction.meta || 'Expense')
        }))
    ]
        .filter((item) => item.date && !Number.isNaN(item.date.getTime()))
        .sort((a, b) => b.date - a.date)
        .slice(0, 40)
        .map((item) => ({
            ...item,
            date: item.date.toISOString()
        }));

    return {
        selectedYear,
        selectedMonth: selectedMonth || 'all',
        summary: {
            totalRevenue,
            totalSalaryPaid,
            totalExpenses,
            pendingSalary,
            netProfit: totalRevenue - totalExpenses - totalSalaryPaid
        },
        chart: chartBuckets,
        transactions
    };
}

app.get('/api/admin/finance-overview', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }
        const payload = await buildFinanceDashboardPayload({ year: req.query.year, month: req.query.month });

        res.json({
            success: true,
            summary: {
                totalRevenue: payload.summary.totalRevenue,
                totalExpenses: payload.summary.totalExpenses,
                totalSalariesPaid: payload.summary.totalSalaryPaid,
                totalSalaryPaid: payload.summary.totalSalaryPaid,
                pendingDues: payload.summary.pendingSalary,
                totalExpectedPayouts: payload.summary.pendingSalary,
                pendingStaffSalary: payload.summary.pendingSalary,
                pendingSalary: payload.summary.pendingSalary,
                netProfit: payload.summary.netProfit
            },
            chart: payload.chart,
            filters: {
                year: payload.selectedYear,
                month: payload.selectedMonth
            },
            transactions: payload.transactions
        });
    } catch (e) {
        console.error('Admin finance overview error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to fetch finance overview.' });
    }
});

app.get('/api/finance/stats', checkAuth, checkAdmin, async (req, res) => {
    try {
        const payload = await buildFinanceDashboardPayload({ year: req.query.year, month: req.query.month });
        res.json({
            success: true,
            totalRevenue: payload.summary.totalRevenue,
            totalSalaryPaid: payload.summary.totalSalaryPaid,
            totalExpenses: payload.summary.totalExpenses,
            pendingSalary: payload.summary.pendingSalary,
            netProfit: payload.summary.netProfit,
            chart: payload.chart,
            transactions: payload.transactions,
            filters: {
                year: payload.selectedYear,
                month: payload.selectedMonth
            }
        });
    } catch (e) {
        console.error('Finance stats error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to fetch finance stats.' });
    }
});

app.get('/api/admin/attendance-log', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const search = String(req.query.search || '').trim();
        const status = String(req.query.status || 'all').trim();
        const month = parsePositiveInt(req.query.month, 0);
        const year = parsePositiveInt(req.query.year, 0);
        const page = parsePositiveInt(req.query.page, 1);
        const limit = Math.min(parsePositiveInt(req.query.limit, 10), 50);
        const query = {};

        if (month && year) {
            query.dateString = { $regex: new RegExp(monthRegexString(month, year)) };
        }
        if (status && status.toLowerCase() !== 'all') {
            query.status = status;
        }
        if (search) {
            const regex = new RegExp(escapeRegex(search), 'i');
            query.$or = [{ staffName: regex }, { staffEmail: regex }, { empId: regex }];
        }

        const total = await Attendance.countDocuments(query);
        const totalPages = Math.max(1, Math.ceil(total / limit));
        const safePage = Math.min(page, totalPages);
        const rows = await Attendance.find(query)
            .sort({ dateString: -1, date: -1, checkInTime: -1 })
            .skip((safePage - 1) * limit)
            .limit(limit)
            .lean();

        const attendance = rows.map((rec) => {
            const metrics = calculateAttendanceMetrics(rec, new Date());
            return {
                ...rec,
                totalWorkingMsLive: rec.checkOutTime ? Number(rec.totalWorkingMs || 0) : metrics.netWorkingMs,
                totalBreakMsLive: metrics.totalBreakMs
            };
        });

        res.json({
            success: true,
            attendance,
            pagination: {
                page: safePage,
                limit,
                total,
                totalPages
            }
        });
    } catch (e) {
        console.error('Admin attendance log error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to fetch attendance log.' });
    }
});

// 1. Get all staff list
app.get('/api/admin/staff', checkAuth, async (req, res) => {
    try {
        const staff = await Staff.find().sort({ date: -1 });
        res.json({ success: true, staff: staff });
    } catch (e) { res.status(500).json({ error: "Failed to fetch staff" }); }
});

// 2. Add new staff
app.post('/api/admin/add-staff', checkAuth, async (req, res) => {
    try {
        const { name, email, password, role, joiningDate, whatsappNumber, notificationPreferences } = req.body;

        const existingStaff = await Staff.findOne({ email });
        if (existingStaff) return res.status(400).json({ success: false, error: "Email already exists!" });
        if (typeof password !== 'string' || !password.length) {
            return res.status(400).json({ success: false, error: "Password is required!" });
        }

        // 🟢 Naya code: Ek unique EMP ID generate karo (e.g., VS-4821)
        let newEmpId;
        let isUnique = false;
        while (!isUnique) {
            newEmpId = 'VS-' + Math.floor(1000 + Math.random() * 9000);
            const checkId = await Staff.findOne({ empId: newEmpId });
            if (!checkId) isUnique = true; // Agar ID pehle se kisi ke paas nahi hai, toh confirm karo
        }

        const rawEnteredPassword = password;
        const hashedPassword = await bcrypt.hash(rawEnteredPassword, 10);
        const parsedJoiningDate = joiningDate ? new Date(joiningDate) : null;
        const normalizedJoiningDate = parsedJoiningDate && !Number.isNaN(parsedJoiningDate.getTime()) ? parsedJoiningDate : null;
        const qrCodeString = getStaffVerificationUrl(newEmpId, req);

        const newStaff = new Staff({
            empId: newEmpId,
            qrCodeString,
            name,
            email,
            password: hashedPassword,
            role: normalizeStaffRoleInput(role),
            joiningDate: normalizedJoiningDate,
            whatsappNumber: whatsappNumber || '',
            notificationPreferences: Array.isArray(notificationPreferences) ? notificationPreferences : []
        });
        await newStaff.save();

        // 🟢 ONBOARDING EMAIL: Generate PDFs and send welcome email (background — don't block response)
        (async () => {
            const staffName = newStaff.name || 'Team Member';
            const staffRole = newStaff.role || 'Staff';
            const staffEmail = newStaff.email;
            const staffEmpId = newStaff.empId || 'N/A';
            const joinDate = newStaff.joiningDate
                ? new Date(newStaff.joiningDate).toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' })
                : new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
            const joiningLetterHtml = buildJoiningLetterHtml({
                staffName,
                staffRole,
                staffEmail,
                staffEmpId,
                joinDate
            });
            const roleLetterHtml = buildRoleDescriptionHtml({
                staffName,
                staffRole,
                staffEmpId,
                joinDate
            });
            const welcomeGuideHtml = buildWelcomeGuideHtml({
                staffName,
                staffEmail,
                staffEmpId,
                joinDate
            });

            try {
                const [joiningBuf, roleBuf, welcomeBuf] = await Promise.all([
                    renderHtmlToPdfBuffer(joiningLetterHtml),
                    renderHtmlToPdfBuffer(roleLetterHtml),
                    renderHtmlToPdfBuffer(welcomeGuideHtml)
                ]);

                console.log(`📄 Onboarding PDFs generated for ${staffName} (${staffEmpId}).`);

                const joiningPdfBase64 = Buffer.from(joiningBuf).toString('base64');
                const rolePdfBase64 = Buffer.from(roleBuf).toString('base64');
                const welcomePdfBase64 = Buffer.from(welcomeBuf).toString('base64');
                const safeStaffName = escapeHtml(staffName);
                const safeStaffRole = escapeHtml(staffRole);
                const safeStaffEmail = escapeHtml(staffEmail);
                const safeStaffEmpId = escapeHtml(staffEmpId);
                const safeJoinDate = escapeHtml(joinDate);
                const safeEnteredPassword = escapeHtml(rawEnteredPassword);
                const loginPortal = 'https://vibespheremedia.in/staff-login';

                const mailOptions = {
                    from: process.env.EMAIL_USER,
                    fromName: 'VibeSphere Media - HR',
                    to: staffEmail,
                    subject: `Welcome to VibeSphere Media, ${staffName}`,
                    text: `Hello ${staffName},

Welcome to VibeSphere Media. We are excited to have you join as ${staffRole}.

Login ID: ${staffEmail}
Password: ${rawEnteredPassword}
Employee ID: ${staffEmpId}
Login Portal: ${loginPortal}

Your onboarding pack is attached:
- Joining Letter
- Role Description
- Welcome Guide

Joining Date: ${joinDate}

Team VibeSphere
People & Culture`,
                    html: `
                        <div style="font-family:'Lato','Segoe UI',Arial,sans-serif;max-width:640px;margin:0 auto;padding:28px 20px;background:linear-gradient(180deg,#edf4ff 0%,#f8fbff 42%,#ffffff 100%);">
                            <div style="background:#ffffff;border:1px solid #dce7f5;border-radius:28px;overflow:hidden;box-shadow:0 22px 54px rgba(15,23,42,0.10);">
                                <div style="padding:30px 30px 22px;background:linear-gradient(135deg,#16233b 0%,#203759 48%,#4e7bff 100%);color:#ffffff;">
                                    <div style="display:flex;align-items:center;gap:14px;margin-bottom:18px;">
                                        <div style="width:52px;height:52px;border-radius:18px;background:rgba(255,255,255,0.12);display:flex;align-items:center;justify-content:center;font-family:'Montserrat','Segoe UI',Arial,sans-serif;font-size:20px;font-weight:800;">VS</div>
                                        <div>
                                            <div style="font-family:'Montserrat','Segoe UI',Arial,sans-serif;font-size:24px;font-weight:800;letter-spacing:-0.03em;">Welcome to VibeSphere</div>
                                            <div style="margin-top:6px;font-size:13px;color:rgba(255,255,255,0.78);">Your staff account and onboarding documents are ready.</div>
                                        </div>
                                    </div>
                                    <div style="font-size:15px;line-height:1.75;color:rgba(255,255,255,0.92);">
                                        Dear <strong>${safeStaffName}</strong>,<br>
                                        We are pleased to welcome you to <strong>VibeSphere Media</strong> as <strong>${safeStaffRole}</strong>. Your official onboarding pack is attached below for reference.
                                    </div>
                                </div>

                                <div style="padding:28px 30px 30px;">
                                    <div style="background:linear-gradient(135deg,#eff6ff 0%,#f8fafc 100%);border:1px solid #d8e6fb;border-radius:22px;padding:20px 22px;margin-bottom:18px;">
                                        <div style="font-family:'Montserrat','Segoe UI',Arial,sans-serif;font-size:16px;font-weight:800;color:#16233b;margin-bottom:14px;">Your Login Details</div>
                                        <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;">
                                            <div style="background:#ffffff;border:1px solid #dce7f5;border-radius:16px;padding:14px 16px;">
                                                <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#6d7788;margin-bottom:6px;">Login ID</div>
                                                <div style="font-size:14px;font-weight:700;color:#16233b;word-break:break-word;">${safeStaffEmail}</div>
                                            </div>
                                            <div style="background:#ffffff;border:1px solid #dce7f5;border-radius:16px;padding:14px 16px;">
                                                <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#6d7788;margin-bottom:6px;">Password</div>
                                                <div style="font-size:15px;font-weight:800;color:#16233b;font-family:'SFMono-Regular','Consolas','Liberation Mono',monospace;">${safeEnteredPassword}</div>
                                            </div>
                                            <div style="background:#ffffff;border:1px solid #dce7f5;border-radius:16px;padding:14px 16px;">
                                                <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#6d7788;margin-bottom:6px;">Employee ID</div>
                                                <div style="font-size:14px;font-weight:700;color:#16233b;">${safeStaffEmpId}</div>
                                            </div>
                                            <div style="background:#ffffff;border:1px solid #dce7f5;border-radius:16px;padding:14px 16px;">
                                                <div style="font-size:11px;font-weight:700;letter-spacing:0.12em;text-transform:uppercase;color:#6d7788;margin-bottom:6px;">Login Portal</div>
                                                <div style="font-size:14px;font-weight:700;color:#16233b;word-break:break-word;"><a href="${loginPortal}" style="color:#4e7bff;text-decoration:none;">${loginPortal}</a></div>
                                            </div>
                                        </div>
                                    </div>

                                    <div style="background:#ffffff;border:1px solid #dce7f5;border-radius:22px;padding:20px 22px;margin-bottom:18px;">
                                        <div style="font-family:'Montserrat','Segoe UI',Arial,sans-serif;font-size:16px;font-weight:800;color:#16233b;margin-bottom:12px;">Attached Onboarding Pack</div>
                                        <div style="font-size:14px;line-height:1.75;color:#334155;">
                                            Three documents are attached for your onboarding:
                                            <ul style="margin:10px 0 0;padding-left:18px;color:#334155;">
                                                <li><strong>Joining Letter</strong> for your official appointment confirmation</li>
                                                <li><strong>Role Description</strong> for your responsibilities and expectations</li>
                                                <li><strong>Welcome Guide</strong> for a walkthrough of the VibeSphere Staff Dashboard</li>
                                            </ul>
                                        </div>
                                    </div>

                                    <div style="font-size:14px;line-height:1.75;color:#334155;">
                                        Your joining date is <strong>${safeJoinDate}</strong>. If you face any access issue on your first login, please contact the Admin or People &amp; Culture team promptly.
                                    </div>

                                    <div style="margin-top:22px;padding-top:18px;border-top:1px solid #e2e8f0;">
                                        <div style="font-family:'Montserrat','Segoe UI',Arial,sans-serif;font-size:15px;font-weight:800;color:#16233b;">Team VibeSphere</div>
                                        <div style="margin-top:4px;font-size:13px;color:#64748b;">People &amp; Culture | VibeSphere Media</div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    `,
                    attachments: [
                        { filename: `Joining_Letter_${staffEmpId}.pdf`, content: joiningPdfBase64 },
                        { filename: `Role_Description_${staffEmpId}.pdf`, content: rolePdfBase64 },
                        { filename: `Welcome_Guide_${staffEmpId}.pdf`, content: welcomePdfBase64 }
                    ]
                };

                // --- WhatsApp Staff Onboarding Alert ---
                try {
                    let staffPhone = req.body.phone;
                    if (staffPhone) {
                        let cleaned = staffPhone.toString().replace(/\D/g, '');
                        if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
                        if (cleaned.length === 10) cleaned = '91' + cleaned;
                        const alertMsg = `💼 Official Onboarding - VibeSphere Media\n\nWelcome to the team, ${staffName}!\n\nYour official staff account has been created successfully.\nEmployee ID: ${staffEmpId}\nRole: ${staffRole}\nTemporary Password: ${rawEnteredPassword}\n\nPlease find your official Welcome Pack/Joining Letter attached below. Log in to the staff portal to update your credentials.`;
                        whatsappApi.sendDocumentMessage(cleaned, welcomePdfBase64, `Welcome_Guide_${staffEmpId}.pdf`, alertMsg);
                        console.log(`✅ Onboarding PDF WhatsApp dispatched to ${cleaned}`);
                    }
                } catch (waErr) {
                    console.error('WhatsApp Staff Onboarding Error:', waErr);
                }

                try { await transporter.sendMail(mailOptions); } catch(e) { console.error('Staff Onboarding Email Error:', e); }
                console.log(`📧 Onboarding email sent to ${staffEmail} with 3 PDF attachments.`);
            } catch (onboardErr) {
                console.error(`❌ Onboarding email failed for ${staffEmail}:`, onboardErr.message);
            }
        })();

        res.json({ success: true, message: `Staff Added! ID is ${newEmpId}` });
    } catch (e) {
        console.error('Add staff error:', e.message);
        res.status(500).json({ success: false, error: "Server error!" });
    }
});

app.patch('/api/admin/staff/:id', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const staff = await Staff.findById(req.params.id);
        if (!staff) {
            return res.status(404).json({ success: false, message: 'Staff profile not found.' });
        }

        const nextName = String(req.body.name || '').trim();
        const nextRole = normalizeStaffRoleInput(req.body.role);

        if (!nextName) {
            return res.status(400).json({ success: false, message: 'Staff name is required.' });
        }

        staff.name = nextName;
        staff.role = nextRole;

        if (req.body.whatsappNumber !== undefined) {
            staff.whatsappNumber = req.body.whatsappNumber;
        }
        if (Array.isArray(req.body.notificationPreferences)) {
            staff.notificationPreferences = req.body.notificationPreferences;
        }

        if (!staff.joiningDate) {
            const parsedJoiningDate = req.body.joiningDate ? new Date(req.body.joiningDate) : null;
            if (parsedJoiningDate && !Number.isNaN(parsedJoiningDate.getTime())) {
                staff.joiningDate = parsedJoiningDate;
            }
        }

        await staff.save();
        io.emit('staff_list_updated');

        res.json({
            success: true,
            message: 'Staff profile updated successfully.',
            staff: {
                _id: staff._id,
                name: staff.name,
                email: staff.email,
                role: staff.role,
                empId: staff.empId,
                joiningDate: staff.joiningDate,
                profilePhoto: staff.profilePhoto,
                isOnline: staff.isOnline,
                isMuted: staff.isMuted,
                monthlyTarget: staff.monthlyTarget,
                whatsappNumber: staff.whatsappNumber
            }
        });
    } catch (e) {
        console.error('Update staff profile error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to update staff profile.' });
    }
});
// 3. Delete a staff member
app.delete('/api/admin/delete-staff/:id', checkAuth, async (req, res) => {
    try {
        await Staff.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: "Staff Deleted!" });
    } catch (e) { res.status(500).json({ success: false, error: "Failed to delete" }); }
});

// 4. Get Staff Performance (Work Chart) - FIXED TO SHOW 0 LEADS
app.get('/api/admin/staff-performance', checkAuth, async (req, res) => {
    try {
        // 1. Pehle saare staff ko lao aur sabka khata 0 se shuru karo
        const allStaff = await Staff.find();
        const performance = {};

        allStaff.forEach(staff => {
            performance[staff.email] = { total: 0, completed: 0, pending: 0, details: [] };
        });

        // 2. Ab saari leads (tasks) lao aur jiske naam par hai usme jod do
        const tasks = await Task.find().sort({ dateAssigned: -1 });

        tasks.forEach(task => {
            const email = task.assignedTo;

            // Agar email assigned hai, tabhi aage badho
            if (email) {
                // Agar ye staff abhi bhi system me hai
                if (performance[email]) {
                    performance[email].total++;
                    if (task.status === 'interested' || task.status === 'rejected') {
                        performance[email].completed++;
                    } else {
                        performance[email].pending++;
                    }
                    performance[email].details.push(task);
                } else {
                    // (Edge Case) Agar staff delete ho chuka hai, par uski purani lead padi hai
                    performance[email] = { total: 1, completed: 0, pending: 1, details: [task] };
                    if (task.status === 'interested' || task.status === 'rejected') {
                        performance[email].completed = 1;
                        performance[email].pending = 0;
                    }
                }
            }
        });

        res.json({ success: true, performance: performance });
    } catch (e) { res.status(500).json({ error: "Failed to fetch performance" }); }
});
// 5. Assign New Lead (Task)
// 5. Assign New Lead (Task)
app.post('/api/admin/add-task', checkAuth, async (req, res) => {
    try {
        const { clientName, contactNumber, servicePitch, assignedTo } = req.body;
        const normalizedAssignedTo = String(assignedTo || '').trim().toLowerCase();

        if (!normalizedAssignedTo) {
            return res.status(400).json({ success: false, error: 'Assigned staff is required.' });
        }

        const staffExists = await Staff.findOne({ email: normalizedAssignedTo }).select('_id name whatsappNumber').lean();
        if (!staffExists) {
            return res.status(404).json({ success: false, error: 'Assigned staff member not found.' });
        }

        const newTask = new Task({
            clientName,
            contactNumber,
            servicePitch,
            assignedTo: normalizedAssignedTo,
            status: 'pending'
        });
        await newTask.save();

        // 🟢 REAL-TIME: Notify assigned staff and Admin
        io.to(normalizedAssignedTo).emit('lead_assigned', { clientName, servicePitch });
        io.emit('staff_list_updated'); // Refresh Admin's staffView if needed

        // 📱 WhatsApp Alert to Staff
        if (staffExists.whatsappNumber) {
            const alertMsg = `🚀 New Lead/Task Assigned!\n\nHey ${staffExists.name || 'Team'}, a new lead/task has been assigned to you by Admin.\n\n👤 Client: ${clientName}\n📝 Pitch/Service: ${servicePitch}\n\nPlease complete this as soon as possible.`;
            let cleaned = staffExists.whatsappNumber.toString().replace(/\D/g, '');
            if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
            if (cleaned.length === 10) cleaned = '91' + cleaned;
            whatsappApi.sendTextMessage(cleaned, alertMsg).catch(err => console.error("Lead WA Err:", err));
        }

        // 🧠 AI Lead Scoring (Background - Non-blocking)
        scoreLeadWithAI(newTask._id, newTask);

        res.json({ success: true, message: "Lead Assigned Successfully!" });
    } catch (e) { res.status(500).json({ success: false, error: "Failed to assign lead" }); }
});

app.post('/api/admin/reassign-task', checkAuth, async (req, res) => {
    try {
        const { taskId, assignedTo } = req.body;
        const task = await Task.findById(taskId);

        if (!task) {
            return res.status(404).json({ success: false, message: 'Task not found.' });
        }

        const normalizedAssignedTo = String(assignedTo || '').trim().toLowerCase();
        if (!normalizedAssignedTo) {
            return res.status(400).json({ success: false, message: 'Assigned staff is required.' });
        }

        const staffExists = await Staff.findOne({ email: normalizedAssignedTo }).select('_id').lean();
        if (!staffExists) {
            return res.status(404).json({ success: false, message: 'Assigned staff member not found.' });
        }

        const currentAssignedTo = String(task.assignedTo || '').trim().toLowerCase();
        if (currentAssignedTo && currentAssignedTo === normalizedAssignedTo) {
            return res.json({ success: true, message: 'Task is already assigned to this staff member.' });
        }

        if (currentAssignedTo && currentAssignedTo !== normalizedAssignedTo) {
            const assignedAtMs = new Date(task.dateAssigned).getTime();
            const reassignmentWindowMs = 24 * 60 * 60 * 1000;

            if (Number.isFinite(assignedAtMs) && (Date.now() - assignedAtMs) > reassignmentWindowMs) {
                return res.status(400).json({ success: false, message: 'Cannot reassign after 24 hours' });
            }
        }

        task.assignedTo = normalizedAssignedTo;
        task.dateAssigned = new Date();
        await task.save();

        io.to(normalizedAssignedTo).emit('lead_assigned', {
            clientName: task.clientName,
            servicePitch: task.servicePitch
        });
        io.emit('task_updated', task);
        io.emit('staff_list_updated');

        res.json({ success: true, message: 'Task reassigned successfully.' });
    } catch (e) {
        console.error('Task reassign error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to reassign task.' });
    }
});

// 6. Post a Notice (Notification)
app.post('/api/admin/add-notice', checkAuth, async (req, res) => {
    try {
        const { title, message } = req.body;

        const newNotice = new Notice({ title, message, author: "Admin" });
        await newNotice.save();

        // 🟢 REAL-TIME: Notify all online staff
        io.emit('notice_posted');

        // 📱 WhatsApp Notification
        sendTargetedMessage('SYSTEM_ALERTS', `📢 *New System Notice* 📢\n\n*${title}*\n\n${message}`).catch(err => console.error("WhatsApp Dispatch Error:", err));

        res.json({ success: true, message: "Notice Posted on Staff Board!" });
    } catch (e) { res.status(500).json({ success: false, error: "Failed to post notice" }); }
});

// 🟢 YAHAN PASTE KARNA HAI TERA NAYA CODE:
// 7. Delete a Assigned Lead (Task)
app.delete('/api/admin/delete-task/:id', checkAuth, async (req, res) => {
    try {
        await Task.findByIdAndDelete(req.params.id);

        // 🟢 REAL-TIME: Notify Admin and Staff
        io.emit('lead_deleted', req.params.id);

        res.json({ success: true, message: "Lead Deleted Successfully!" });
    } catch (e) {
        res.status(500).json({ success: false, error: "Failed to delete lead" });
    }
});

app.post('/api/admin/bounty-tasks', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const title = String(req.body.title || '').trim();
        const description = String(req.body.description || '').trim();
        const assignedStaffEmail = String(req.body.assignedStaffEmail || '').trim().toLowerCase();
        const bountyAmount = Number(req.body.bountyAmount || 0);

        if (!title || !assignedStaffEmail || bountyAmount <= 0) {
            return res.status(400).json({ success: false, message: 'Title, staff email, and bounty amount are required.' });
        }

        const staff = await Staff.findOne({ email: assignedStaffEmail }).select('name email').lean();
        if (!staff) {
            return res.status(404).json({ success: false, message: 'Assigned staff member not found.' });
        }

        const task = await StaffBountyTask.create({
            title,
            description,
            assignedStaffEmail,
            bountyAmount
        });

        io.to(assignedStaffEmail).emit('bounty_task_assigned', {
            taskId: task._id,
            title: task.title,
            bountyAmount: task.bountyAmount,
            assignedStaffEmail
        });
        io.to('Admin').emit('bounty_task_updated', { action: 'created', taskId: task._id });

        res.json({ success: true, message: 'Task assigned successfully.', task });
    } catch (e) {
        console.error('Create bounty task error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to create bounty task.' });
    }
});

app.get('/api/admin/bounty-tasks', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const status = String(req.query.status || '').trim();
        const query = status ? { status } : {};
        const tasks = await StaffBountyTask.find(query).sort({ createdAt: -1, updatedAt: -1 }).lean();
        const enriched = await enrichStaffBountyTasks(tasks);

        res.json({ success: true, tasks: enriched });
    } catch (e) {
        console.error('List bounty tasks error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to fetch bounty tasks.' });
    }
});

app.patch('/api/admin/bounty-tasks/:id', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const task = await StaffBountyTask.findById(req.params.id);
        if (!task) {
            return res.status(404).json({ success: false, message: 'Task not found.' });
        }
        if (task.status === 'Approved') {
            return res.status(400).json({ success: false, message: 'Approved tasks cannot be edited.' });
        }

        const previousAssignedEmail = task.assignedStaffEmail;
        const title = String(req.body.title || task.title || '').trim();
        const description = String(req.body.description || '').trim();
        const assignedStaffEmail = String(req.body.assignedStaffEmail || task.assignedStaffEmail || '').trim().toLowerCase();
        const bountyAmount = Number(req.body.bountyAmount ?? task.bountyAmount ?? 0);

        if (!title || !assignedStaffEmail || bountyAmount <= 0) {
            return res.status(400).json({ success: false, message: 'Title, staff email, and bounty amount are required.' });
        }

        const staff = await Staff.findOne({ email: assignedStaffEmail }).select('name email').lean();
        if (!staff) {
            return res.status(404).json({ success: false, message: 'Assigned staff member not found.' });
        }

        task.title = title;
        task.description = description;
        task.assignedStaffEmail = assignedStaffEmail;
        task.bountyAmount = bountyAmount;
        await task.save();

        if (previousAssignedEmail && previousAssignedEmail !== assignedStaffEmail) {
            io.to(previousAssignedEmail).emit('bounty_task_updated', { action: 'reassigned', taskId: task._id });
        }
        io.to(assignedStaffEmail).emit('bounty_task_updated', { action: 'edited', taskId: task._id });
        io.to('Admin').emit('bounty_task_updated', { action: 'edited', taskId: task._id });

        res.json({ success: true, message: 'Task updated successfully.', task });
    } catch (e) {
        console.error('Update bounty task error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to update task.' });
    }
});

app.patch('/api/admin/bounty-tasks/:id/revision', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const adminFeedback = String(req.body.adminFeedback || '').trim();
        if (!adminFeedback) {
            return res.status(400).json({ success: false, message: 'Revision feedback is required.' });
        }

        const task = await StaffBountyTask.findById(req.params.id);
        if (!task) {
            return res.status(404).json({ success: false, message: 'Task not found.' });
        }
        if (task.status === 'Approved') {
            return res.status(400).json({ success: false, message: 'Approved tasks cannot be moved back to revision.' });
        }
        if (task.status !== 'Submitted') {
            return res.status(400).json({ success: false, message: 'Only submitted tasks can be sent for revision.' });
        }

        task.status = 'Revision';
        task.adminFeedback = adminFeedback;
        await task.save();

        io.to(task.assignedStaffEmail).emit('bounty_task_updated', { action: 'revision', taskId: task._id });
        io.to('Admin').emit('bounty_task_updated', { action: 'revision', taskId: task._id });

        res.json({ success: true, message: 'Revision requested successfully.' });
    } catch (e) {
        console.error('Request bounty task revision error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to request revision.' });
    }
});

app.patch('/api/admin/bounty-tasks/:id/approve', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const task = await StaffBountyTask.findById(req.params.id);
        if (!task) {
            return res.status(404).json({ success: false, message: 'Task not found.' });
        }
        if (task.status === 'Approved') {
            return res.status(400).json({ success: false, message: 'Task is already approved.' });
        }
        if (task.status !== 'Submitted') {
            return res.status(400).json({ success: false, message: 'Only submitted tasks can be approved.' });
        }

        const staff = await Staff.findOne({ email: task.assignedStaffEmail });
        if (!staff) {
            return res.status(404).json({ success: false, message: 'Assigned staff member not found.' });
        }

        task.status = 'Approved';
        task.approvedAt = new Date();
        task.adminFeedback = '';
        await task.save();

        await Staff.updateOne(
            { _id: staff._id },
            { $inc: { pendingPayout: Number(task.bountyAmount || 0), totalEarnings: Number(task.bountyAmount || 0) } }
        );

        io.to(task.assignedStaffEmail).emit('bounty_task_updated', { action: 'approved', taskId: task._id, bountyAmount: task.bountyAmount });
        io.to('Admin').emit('bounty_task_updated', { action: 'approved', taskId: task._id, bountyAmount: task.bountyAmount });

        res.json({ success: true, message: 'Task approved and bounty added to pending payout.' });
    } catch (e) {
        console.error('Approve bounty task error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to approve task.' });
    }
});

app.delete('/api/admin/bounty-tasks/:id', checkAuth, async (req, res) => {
    try {
        if (!['Admin', 'SuperAdmin', 'SubAdmin'].includes(req.user?.role)) {
            return res.status(403).json({ success: false, message: 'Admin access required.' });
        }

        const task = await StaffBountyTask.findByIdAndDelete(req.params.id).lean();
        if (!task) {
            return res.status(404).json({ success: false, message: 'Task not found.' });
        }

        io.to(task.assignedStaffEmail).emit('bounty_task_updated', { action: 'deleted', taskId: task._id });
        io.to('Admin').emit('bounty_task_updated', { action: 'deleted', taskId: task._id });

        res.json({ success: true, message: 'Task deleted successfully.' });
    } catch (e) {
        console.error('Delete bounty task error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to delete task.' });
    }
});

// ==========================================
// 🎧 HELPDESK TICKETING APIs
// ==========================================

// Client creates a ticket
app.post('/api/client/create-ticket', async (req, res) => {
    try {
        const { email, name, subject, issue, orderId, category, subcategory, actionRequired, status, chatActive, isLiveChat, offlineQuery } = req.body;
        if (!subject || !issue) return res.status(400).json({ success: false, message: 'Subject and issue are required' });

        let finalSubject = subject;
        if (typeof finalSubject === 'string' && finalSubject.startsWith('Offline Query')) {
            finalSubject = finalSubject.replace('Offline Query', 'Support Ticket');
        }

        const ticket = new Ticket({
            clientEmail: email,
            clientName: name,
            subject: finalSubject,
            issue,
            orderId: orderId || '',
            category: category === 'Offline Support' ? 'Standard Support' : (category || ''),
            subcategory: subcategory === 'Offline Query' ? 'Standard Query' : (subcategory || ''),
            actionRequired: actionRequired || '',
            status: status || 'Open',
            chatActive: chatActive || false,
            isLiveChat: isLiveChat || false,
            offlineQuery: offlineQuery || false
        });
        await ticket.save();
        io.to('admin_room').emit('new_support_ticket', ticket);
        res.json({ success: true, message: 'Ticket created successfully! 🎫', ticketId: ticket._id });
    } catch (e) { res.status(500).json({ success: false, error: 'Failed to create ticket' }); }
});

// Client verifies their Order ID to fetch details
app.post('/api/client/verify-order', checkAuth, async (req, res) => {
    try {
        const { orderId } = req.body;
        if (!orderId) return res.status(400).json({ success: false, message: 'Order ID is required' });
        const cleanedId = orderId.trim();
        const order = await Order.findOne({
            $or: [
                { orderId: cleanedId },
                { orderId: '#' + cleanedId },
                { orderId: cleanedId.replace('#', '') }
            ],
            email: req.user.email
        });
        if (!order) {
            return res.json({ success: false, message: 'Order not found or does not belong to you.' });
        }
        res.json({
            success: true,
            orderType: order.orderType || 'agency',
            packageName: order.package || 'Custom Project',
            orderId: order.orderId
        });
    } catch (e) {
        res.status(500).json({ success: false, message: 'Server error verifying order.' });
    }
});

// Client checks if any agent is currently online
app.get('/api/client/check-agent-online', async (req, res) => {
    try {
        const onlineStaff = await Staff.findOne({ isOnline: true });
        res.json({ success: true, online: !!onlineStaff });
    } catch (e) {
        res.status(500).json({ success: false, online: false });
    }
});

// Admin/Staff views all refill tickets
app.get('/api/admin/refills', checkAuth, async (req, res) => {
    try {
        const tickets = await Ticket.find({ actionRequired: 'Refill' }).sort({ date: -1 });
        res.json({ success: true, tickets });
    } catch (e) { res.status(500).json({ success: false }); }
});

// Admin/Staff initiates a refill request
app.post('/api/admin/start-refill', checkAuth, async (req, res) => {
    try {
        const { ticketId } = req.body;
        const ticket = await Ticket.findById(ticketId);
        if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });
        const startMsg = '🚀 Your refill request has been initiated and is currently in progress.';
        ticket.status = 'Pending';
        ticket.replies.push({ sender: 'System/Admin', message: startMsg, text: startMsg, createdAt: new Date() });
        await ticket.save();
        // Broadcast the initiate message live into the ticket's socket room
        io.to(`support_ticket_${ticketId}`).emit('support_receive_msg', {
            sender: 'System/Admin',
            text: startMsg,
            ticketId: String(ticketId),
            createdAt: new Date()
        });
        if (ticket.isLiveChat) {
            io.to(`support_ticket_${ticketId}`).emit('support_chat_terminated', { ticketId, userType: 'Admin', status: 'Pending' });
        }
        res.json({ success: true, message: 'Refill started!' });
    } catch (e) {
        res.status(500).json({ success: false, message: 'Failed to start refill' });
    }
});

// Admin/Staff processes a refill request in one click
app.post('/api/admin/process-refill', checkAuth, async (req, res) => {
    try {
        const { ticketId } = req.body;
        const ticket = await Ticket.findById(ticketId);
        if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });
        const successMsg = '✅ Your refill request has been successfully processed and completed!';
        ticket.actionRequired = 'Completed';
        ticket.status = 'Resolved';
        ticket.chatActive = false;
        ticket.replies.push({ sender: 'System/Admin', message: successMsg, text: successMsg, createdAt: new Date() });
        await ticket.save();
        // Broadcast the success message live into the ticket's socket room
        io.to(`support_ticket_${ticketId}`).emit('support_receive_msg', {
            sender: 'System/Admin',
            text: successMsg,
            ticketId: String(ticketId),
            createdAt: new Date()
        });
        // Signal the user frontend to lock the input (session resolved) only if it's a live chat
        if (ticket.isLiveChat) {
            io.to(`support_ticket_${ticketId}`).emit('support_chat_closed', { resolved: true });
        }
        res.json({ success: true, message: 'Refill processed!' });
    } catch (e) {
        res.status(500).json({ success: false, message: 'Failed to process refill' });
    }
});

// Client views own tickets
app.post('/api/client/my-tickets', checkAuth, async (req, res) => {
    try {
        const tickets = await Ticket.find({ clientEmail: req.user.email }).sort({ date: -1 });
        res.json({ success: true, tickets });
    } catch (e) { res.status(500).json({ success: false }); }
});

// Client reopens a closed ticket
app.post('/api/client/reopen-ticket', checkAuth, async (req, res) => {
    try {
        const { ticketId } = req.body;
        if (!ticketId) return res.status(400).json({ success: false, message: 'Ticket ID is required.' });
        const ticket = await Ticket.findOne({ _id: ticketId, clientEmail: req.user.email });
        if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found or access denied.' });
        if (ticket.status !== 'Closed' && ticket.status !== 'Resolved') return res.json({ success: false, message: 'Only closed or resolved tickets can be reopened.' });
        ticket.status = 'Pending';
        ticket.chatActive = true;
        ticket.replies.push({
            sender: 'System',
            message: 'User reopened this ticket.',
            text: 'User reopened this ticket.',
            createdAt: new Date()
        });
        await ticket.save();
        res.json({ success: true, ticket });
    } catch (e) {
        console.error('Reopen ticket error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to reopen ticket.' });
    }
});

// Admin/Staff views all tickets
app.get('/api/admin/tickets', checkAuth, async (req, res) => {
    try {
        const { search } = req.query;
        let query = {};
        if (search && search.trim() !== '') {
            const regex = new RegExp(search.trim(), 'i');
            query = {
                $or: [
                    { ticketNumber: regex },
                    { orderId: regex },
                    { clientName: regex },
                    { clientEmail: regex }
                ]
            };
        }
        const tickets = await Ticket.find(query).sort({ date: -1 });
        res.json({ success: true, tickets });
    } catch (e) { res.status(500).json({ success: false }); }
});

// Admin/Staff updates ticket status + adds reply
app.post('/api/admin/update-ticket', checkAuth, async (req, res) => {
    try {
        const { ticketId, status, reply, sender } = req.body;
        const update = {};
        if (status) update.status = status;
        const ticket = await Ticket.findById(ticketId);
        if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found' });
        if (status) {
            ticket.status = status;
            if (status === 'Resolved' || status === 'Closed') {
                ticket.chatActive = false;
                if (ticket.actionRequired === 'Refill') {
                    ticket.actionRequired = 'Completed';
                }
            }
        }
        if (reply) ticket.replies.push({ sender: sender || 'Admin', message: reply });
        await ticket.save();
        res.json({ success: true, message: 'Ticket updated! ✅' });
    } catch (e) { res.status(500).json({ success: false, error: 'Failed to update ticket' }); }
});

// Admin resolves a ticket
app.post('/api/admin/resolve-ticket', checkAuth, async (req, res) => {
    try {
        const { ticketId } = req.body;
        const ticket = await Ticket.findById(ticketId);
        if (!ticket) return res.status(404).json({ success: false, message: 'Ticket not found.' });

        ticket.status = 'Resolved';
        ticket.chatActive = false;
        if (ticket.actionRequired === 'Refill') {
            ticket.actionRequired = 'Completed';
        }
        if (ticket.isLiveChat) {
            const msg = 'Support Executive marked this ticket as Resolved.';
            ticket.replies.push({
                sender: 'System',
                text: msg,
                message: msg,
                createdAt: new Date(),
                date: new Date()
            });
        }
        await ticket.save();

        if (ticket.isLiveChat) {
            // Broadcast to dynamic client rooms that session terminated & resolved
            io.to(`support_ticket_${ticketId}`).emit('support_chat_terminated', { ticketId, userType: 'Admin', status: 'Resolved' });
            io.to(`support_ticket_${ticketId}`).emit('support_chat_closed');
        }

        res.json({ success: true, message: 'Ticket marked as Resolved successfully! ✅' });
    } catch (e) {
        res.status(500).json({ success: false, error: 'Failed to resolve ticket.' });
    }
});

// Staff mobile inbox: view all customer tickets
app.get('/api/staff/customer-support/tickets', checkStaffSession, async (req, res) => {
    try {
        const tickets = await Ticket.find().sort({ date: -1 });
        res.json({ success: true, tickets });
    } catch (e) {
        res.status(500).json({ success: false, message: 'Failed to fetch customer tickets.' });
    }
});

// Staff mobile inbox: reply to customer tickets or resolve them
app.post('/api/staff/customer-support/reply', checkStaffSession, async (req, res) => {
    try {
        const { ticketId, reply, status } = req.body;
        const ticket = await Ticket.findById(ticketId);

        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Ticket not found' });
        }

        if (status) {
            ticket.status = status;
        }

        if (reply) {
            ticket.replies.push({
                sender: req.staff?.name || 'Staff',
                message: String(reply).trim()
            });
        }

        await ticket.save();

        res.json({
            success: true,
            message: 'Customer ticket updated successfully.',
            ticket
        });
    } catch (e) {
        res.status(500).json({ success: false, message: 'Failed to update customer ticket.' });
    }
});

// ==========================================
// 🏢 STAFF INTERNAL HELPDESK APIs
// ==========================================

// Staff creates an internal ticket (HR / IT / Accounts / General)
app.post('/api/staff-helpdesk/create', checkStaffSession, async (req, res) => {
    try {
        const { category, subject, issue, priority } = req.body;
        if (!subject || !issue) {
            return res.status(400).json({ success: false, message: 'Subject and issue are required.' });
        }
        const staffEmail = req.staff?.email || req.body.email;
        const staffName = req.staff?.name || req.body.name || 'Staff';
        if (!staffEmail) {
            return res.status(400).json({ success: false, message: 'Staff email is required.' });
        }
        const ticket = new StaffTicket({
            staffEmail,
            staffName,
            category: category || 'General',
            subject: subject.trim(),
            issue: issue.trim(),
            priority: priority || 'Normal'
        });
        await ticket.save();
        res.json({ success: true, message: 'Internal ticket created successfully! 🎫' });
    } catch (e) {
        console.error('Staff helpdesk create error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to create internal ticket.' });
    }
});

// Staff fetches their own internal tickets
app.get('/api/staff-helpdesk/my-tickets', checkStaffSession, async (req, res) => {
    try {
        const email = req.query.email || req.staff?.email;
        if (!email) {
            return res.status(400).json({ success: false, message: 'Email is required.' });
        }
        const tickets = await StaffTicket.find({ staffEmail: email }).sort({ date: -1 });
        res.json({ success: true, tickets });
    } catch (e) {
        console.error('Staff helpdesk fetch error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to fetch internal tickets.' });
    }
});

// Admin views all staff internal tickets
app.get('/api/admin/staff-tickets', checkAuth, async (req, res) => {
    try {
        const tickets = await StaffTicket.find().sort({ date: -1 });
        res.json({ success: true, tickets });
    } catch (e) {
        console.error('Admin staff tickets fetch error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to fetch staff tickets.' });
    }
});

// Admin replies to or updates status of a staff internal ticket
app.post('/api/admin/update-staff-ticket', checkAuth, async (req, res) => {
    try {
        const { ticketId, status, reply, sender } = req.body;
        const ticket = await StaffTicket.findById(ticketId);
        if (!ticket) {
            return res.status(404).json({ success: false, message: 'Staff ticket not found.' });
        }
        if (status) ticket.status = status;
        if (reply) {
            ticket.replies.push({
                sender: sender || 'Admin',
                message: String(reply).trim()
            });
        }
        await ticket.save();
        res.json({ success: true, message: 'Staff ticket updated! ✅', ticket });
    } catch (e) {
        console.error('Admin staff ticket update error:', e.message);
        res.status(500).json({ success: false, message: 'Failed to update staff ticket.' });
    }
});

// ==========================================
// 💰 EXPENSE TRACKER APIs (Admin Only)
// ==========================================

app.post('/api/admin/add-expense', checkAuth, async (req, res) => {
    try {
        const { title, amount, category } = req.body;
        if (!title || !amount) return res.status(400).json({ success: false, message: 'Title and amount required' });
        const expense = new Expense({
            title,
            amount: Number(amount),
            category: category || 'General',
            transactionType: 'EXPENSE'
        });
        await expense.save();
        const financeTransaction = await FinancialTransaction.create({
            title,
            amount: Number(amount),
            type: 'EXPENSE',
            kind: 'debit',
            category: category || 'General',
            source: 'MANUAL_EXPENSE',
            meta: category || 'General',
            notes: `Manual expense entry for ${title}`,
            expenseId: expense._id,
            date: expense.date
        });
        expense.financeTransactionId = financeTransaction._id;
        await expense.save();
        res.json({ success: true, message: 'Expense added! 💰' });
    } catch (e) { res.status(500).json({ success: false, error: 'Failed to add expense' }); }
});

app.get('/api/admin/expenses', checkAuth, async (req, res) => {
    try {
        const expenses = await Expense.find().sort({ date: -1 });
        res.json({ success: true, expenses });
    } catch (e) { res.status(500).json({ success: false }); }
});

app.delete('/api/admin/delete-expense/:id', checkAuth, async (req, res) => {
    try {
        const expense = await Expense.findById(req.params.id);
        if (expense?.financeTransactionId) {
            await FinancialTransaction.findByIdAndDelete(expense.financeTransactionId);
        }
        await FinancialTransaction.deleteMany({ expenseId: req.params.id, type: 'EXPENSE' });
        await Expense.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: 'Expense deleted! 🗑️' });
    } catch (e) { res.status(500).json({ success: false, error: 'Failed to delete expense' }); }
});

app.get('/api/admin/finance-summary', checkAuth, async (req, res) => {
    try {
        const payload = await buildFinanceDashboardPayload({ year: req.query.year, month: req.query.month });

        res.json({
            success: true,
            totalRevenue: payload.summary.totalRevenue,
            totalExpenses: payload.summary.totalExpenses,
            totalSalaryPaid: payload.summary.totalSalaryPaid,
            pendingSalary: payload.summary.pendingSalary,
            netProfit: payload.summary.netProfit
        });
    } catch (e) { res.status(500).json({ success: false }); }
});

// ==========================================
// 📚 RESOURCE HUB APIs (Knowledge Base)
// ==========================================

app.post('/api/admin/add-resource', checkAuth, upload.single('file'), async (req, res) => {
    try {
        const { title, type, content } = req.body;
        if (!title) return res.status(400).json({ success: false, message: 'Title is required' });

        let resourceContent = content || '';

        // If PDF uploaded, upload to Cloudinary
        if (req.file && type === 'pdf') {
            resourceContent = await uploadToCloudinary(req.file.buffer, req.file.originalname, req.file.mimetype);
        }

        const resource = new Resource({ title, type: type || 'link', content: resourceContent });
        await resource.save();
        res.json({ success: true, message: 'Resource added! 📚' });
    } catch (e) { res.status(500).json({ success: false, error: 'Failed to add resource' }); }
});

app.get('/api/resources', async (req, res) => {
    try {
        const resources = await Resource.find().sort({ date: -1 });
        res.json({ success: true, resources });
    } catch (e) { res.status(500).json({ success: false }); }
});

app.delete('/api/admin/delete-resource/:id', checkAuth, async (req, res) => {
    try {
        await Resource.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: 'Resource deleted! 🗑️' });
    } catch (e) { res.status(500).json({ success: false, error: 'Failed to delete resource' }); }
});

// ==========================================
// ==========================================
// 🎬 VIDEO MEETING APIs (Jitsi)
// ==========================================

app.post('/api/admin/create-meeting', checkAuth, async (req, res) => {
    try {
        const { topic, scheduledTime, password } = req.body;
        if (!topic || !scheduledTime) return res.status(400).json({ success: false, message: 'Topic and time required' });

        const JAAS_APP_ID = process.env.JAAS_APP_ID;
        if (!JAAS_APP_ID || JAAS_APP_ID === 'YOUR_JAAS_APP_ID_HERE') return res.status(500).json({ success: false, message: 'JaaS App ID not configured in .env' });

        // Generate JaaS-formatted room name correctly (Lowercase for XMPP compatibility)
        const appId = JAAS_APP_ID.replace('vpaas-magic-cookie-', '');
        const roomName = `vpaas-magic-cookie-${appId}/vibesphere-meeting-${Date.now()}-${Math.random().toString(36).substring(2, 8)}`.toLowerCase();

        const meeting = new Meeting({
            topic,
            roomName: roomName,
            scheduledTime: new Date(scheduledTime),
            createdBy: 'Admin',
            password: password || ''
        });
        await meeting.save();

        // 🟢 REAL-TIME: Notify all online staff and Admin
        io.emit('meeting_scheduled', { topic, scheduledTime, roomName: roomName });

        res.json({ success: true, message: 'Meeting scheduled! 🎬', meeting });
    } catch (e) {
        console.error('Meeting create error:', e.message);
        res.status(500).json({ success: false, error: 'Failed to create meeting' });
    }
});

// 🟢 NAYA: Meeting Info API (Public)
app.get('/api/meeting-info/:room', async (req, res) => {
    try {
        const roomName = req.params.room;
        // Search by roomName part since DB has full prefix
        const meeting = await Meeting.findOne({ roomName: { $regex: roomName, $options: 'i' } });
        if (!meeting) return res.status(404).json({ success: false, message: "Meeting not found" });

        res.json({
            success: true,
            topic: meeting.topic,
            scheduledTime: meeting.scheduledTime,
            status: meeting.status,
            hasPassword: !!(meeting.password && meeting.password.trim() !== '')
        });
    } catch (e) { res.status(500).json({ success: false }); }
});

// 🟢 NAYA: Verify Meeting Password
app.post('/api/meeting/verify-password', async (req, res) => {
    try {
        const { room, password } = req.body;
        const meeting = await Meeting.findOne({ roomName: { $regex: room, $options: 'i' } });
        if (!meeting) return res.status(404).json({ success: false, message: "Meeting not found" });

        if (meeting.password === password) {
            res.json({ success: true });
        } else {
            res.json({ success: false, message: "Incorrect Password! ❌" });
        }
    } catch (e) { res.status(500).json({ success: false }); }
});

// 🟢 NAYA: Update Meeting Time API
app.put('/api/admin/update-meeting-time', checkAuth, async (req, res) => {
    try {
        const { meetingId, newTime } = req.body;
        const meeting = await Meeting.findByIdAndUpdate(meetingId, { scheduledTime: new Date(newTime) }, { new: true });
        if (!meeting) return res.json({ success: false, message: "Meeting not found" });

        // 🟢 SOCKET: Notify Everyone
        io.emit('meeting_updated', { topic: meeting.topic, scheduledTime: meeting.scheduledTime });

        res.json({ success: true, message: "Meeting rescheduled successfully! ✏️" });
    } catch (e) { res.status(500).json({ success: false, error: "Failed to update time" }); }
});

app.get('/api/meetings', async (req, res) => {
    try {
        const meetings = await Meeting.find().sort({ scheduledTime: -1 });
        res.json({ success: true, meetings });
    } catch (e) { res.status(500).json({ success: false }); }
});

app.delete('/api/admin/delete-meeting/:id', checkAuth, async (req, res) => {
    try {
        await Meeting.findByIdAndDelete(req.params.id);

        // 🟢 REAL-TIME: Notify everyone
        io.emit('meeting_cancelled');

        res.json({ success: true, message: 'Meeting deleted! 🗑️' });
    } catch (e) { res.status(500).json({ success: false, error: 'Failed to delete meeting' }); }
});

app.post('/api/admin/update-meeting-status', checkAuth, async (req, res) => {
    try {
        const { meetingId, status } = req.body;
        await Meeting.findByIdAndUpdate(meetingId, { status });
        if (status === 'Live') io.emit('meeting_going_live', { meetingId });
        res.json({ success: true, message: 'Meeting status updated!' });
    } catch (e) { res.status(500).json({ success: false }); }
});
// ==========================================
// 📜 MANAGE HANDOVERS / CERTIFICATES (ADMIN)
// ==========================================

// 1. Fetch All Certificates
app.get('/api/admin/handovers', checkAuth, async (req, res) => {
    try {
        const certs = await Handover.find().sort({ dateGenerated: -1 });
        res.json({ success: true, certs: certs });
    } catch (e) {
        res.status(500).json({ error: "Failed to fetch certificates" });
    }
});

// 2. Delete Certificate
app.delete('/api/admin/delete-handover/:id', checkAuth, async (req, res) => {
    try {
        await Handover.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: "Certificate Deleted Successfully!" });
    } catch (e) {
        res.status(500).json({ success: false, error: "Failed to delete certificate" });
    }
});

// 3. 📥 RE-DOWNLOAD SAVED CERTIFICATE
app.get('/api/admin/download-saved-handover/:id', async (req, res) => {
    try {
        const cert = await Handover.findById(req.params.id);
        if (!cert) return res.status(404).send("Certificate Not Found");

        const baseUrl = `${req.protocol}://${req.get('host')}`;
        const verifyLink = `${baseUrl}/verify?cert=${cert.certId}`;
        const qrImage = await QRCode.toDataURL(verifyLink);

        const doc = new PDFDocument({ margin: 50, size: 'A4' });
        res.setHeader('Content-disposition', `attachment; filename=Handover_${cert.orderNumber}.pdf`);
        res.setHeader('Content-type', 'application/pdf');
        doc.pipe(res);

        generatePremiumHandoverLayout(doc, cert, qrImage); // Calling Helper Function
    } catch (e) { res.status(500).send("Error downloading PDF"); }
});


// ==========================================
// 🔍 PUBLIC: VERIFY STAFF ID API
// ==========================================
app.get('/api/verify-staff/:id', async (req, res) => {
    try {
        const checkId = req.params.id.toUpperCase().trim(); // Taki log lowercase me dale toh bhi chal jaye
        const staff = await Staff.findOne({ empId: checkId });

        if (staff) {
            res.json({
                success: true,
                staff: { name: staff.name, role: staff.role, profilePhoto: staff.profilePhoto, empId: staff.empId }
            });
        } else {
            res.json({ success: false, message: "🚨 FAKE ID DETECTED: No such person works at VibeSphere Media!" });
        }
    } catch (e) { res.status(500).json({ success: false, error: "Server Error" }); }
});
// 7. Get All Notices (Admin Panel ke liye)
app.get('/api/admin/notices', checkAuth, async (req, res) => {
    try {
        const notices = await Notice.find().sort({ date: -1 });
        res.json({ success: true, notices: notices });
    } catch (e) { res.status(500).json({ error: "Failed to fetch notices" }); }
});

// 8. Delete Notice (Admin Panel se delete karne ke liye)
app.delete('/api/admin/delete-notice/:id', checkAuth, async (req, res) => {
    try {
        await Notice.findByIdAndDelete(req.params.id);

        // 🟢 REAL-TIME: Sync across portals
        io.emit('notice_deleted');

        res.json({ success: true, message: "Notice Deleted Successfully!" });
    } catch (e) { res.status(500).json({ success: false, error: "Failed to delete notice" }); }
});

// 2. Get All Jobs (Public & Admin ke liye)
app.get('/api/jobs', async (req, res) => {
    try {
        const jobs = await Job.find().sort({ date: -1 });
        res.json({ success: true, jobs });
    } catch (e) { res.status(500).json({ error: "Failed to fetch jobs" }); }
});

// 3. Post a New Job (Sirf Admin ke liye)
app.post('/api/admin/add-job', checkAuth, async (req, res) => {
    try {
        const { title, type, location, description } = req.body;
        const newJob = new Job({ title, type, location, description });
        await newJob.save();
        res.json({ success: true, message: "Job Posted Successfully 🚀" });
    } catch (e) { res.status(500).json({ success: false, error: "Failed to post job" }); }
});

// 4. Delete a Job (Sirf Admin ke liye)
app.delete('/api/admin/delete-job/:id', checkAuth, async (req, res) => {
    try {
        await Job.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: "Job Deleted!" });
    } catch (e) { res.status(500).json({ success: false, error: "Failed to delete job" }); }
});

// ==========================================
// 🔍 PUBLIC VERIFICATION API
// ==========================================
app.get('/api/verify-certificate/:certId', async (req, res) => {
    try {
        const cert = await Handover.findOne({ certId: req.params.certId.trim() });
        if (cert) {
            res.json({ success: true, cert });
        } else {
            res.json({ success: false, message: "🚨 Fake/Invalid Certificate Detected!" });
        }
    } catch (e) { res.status(500).json({ success: false }); }
});
// ==========================================
// 📧 RESEND INVOICE API (ADMIN ONLY)
// ==========================================
app.post('/api/admin/resend-invoice', checkAuth, async (req, res) => {
    try {
        const { orderId } = req.body;
        const order = await Order.findOne({ orderId });

        if (!order) return res.json({ success: false, message: "Order not found!" });
        if (!order.email) return res.json({ success: false, message: "Client email not available!" });

        const doc = new PDFDocument({ margin: 0, size: 'A4' });
        let buffers = [];

        // 1. PDF data ko memory mein collect karo
        doc.on('data', buffers.push.bind(buffers));
        doc.on('end', async () => {
            let pdfData = Buffer.concat(buffers);

            // 2. Email bhejne ki taiyari
            let mailOptions = {
                from: process.env.EMAIL_USER,
                to: order.email,
                subject: `Invoice Resent: Order ${order.orderId} - VibeSphere Media`,
                text: `Hi ${order.customerName},\n\nAs requested, please find your official invoice attached for Order ${order.orderId}.\n\nThank you for choosing VibeSphere Media.\n\nRegards,\nTeam VibeSphere`,
                attachments: [{ filename: `Invoice-${order.orderId}.pdf`, content: pdfData }]
            };

            // --- WhatsApp Resend Invoice Alert ---
            try {
                if (order.phone) {
                    let cleaned = order.phone.toString().replace(/\D/g, '');
                    if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
                    if (cleaned.length === 10) cleaned = '91' + cleaned;
                    const alertMsg = `📄 Invoice Re-sent - VibeSphere Media\n\nHi ${order.customerName || 'Customer'}, as requested, we have resent your official invoice for Order #${order.orderId}. Please find the PDF document attached below.`;
                    whatsappApi.sendDocumentMessage(cleaned, pdfData, `Invoice-${order.orderId}.pdf`, alertMsg);
                    console.log(`✅ Resent Invoice PDF dispatched to ${cleaned}`);
                }
            } catch (waErr) {
                console.error('WhatsApp Resend Invoice Error:', waErr);
            }

            // 3. Email Send karo (Background)
            try { transporter.sendMail(mailOptions).catch(err => console.error('Background Email Error:', err)); } catch(e) {}
            res.json({ success: true, message: `Invoice sent successfully to ${order.email}` });
        });

        // 4. Same premium design use karo jo humne PDF ke liye banayi thi
        if (typeof buildProfessionalInvoice === "function") {
            buildProfessionalInvoice(doc, order);
        } else {
            // Fallback agar function na mile
            doc.fontSize(20).text(`VibeSphere Invoice - ${order.orderId}`);
            doc.end();
        }
    } catch (e) {
        console.error(e);
        res.status(500).json({ success: false, message: "Server error" });
    }
});
// ==========================================
// 📄 1. GENERATE & DOWNLOAD NEW HANDOVER
// ==========================================
app.post('/api/admin/generate-handover', checkAuth, async (req, res) => {
    try {
        const { orderNumber, clientName, projectName, deliveryDate, supportDate, liveLink, remarks } = req.body;

        let cert = await Handover.findOne({ orderNumber: orderNumber });
        if (cert) {
            cert.clientName = clientName;
            cert.projectName = projectName;
            cert.deliveryDate = deliveryDate;
            cert.supportDate = supportDate;
            cert.liveLink = liveLink;
            cert.remarks = remarks;
            await cert.save();
        } else {
            const certId = "VIBE-CERT-" + Math.floor(100000 + Math.random() * 900000);
            cert = new Handover({ certId, orderNumber, clientName, projectName, deliveryDate, supportDate, liveLink, remarks });
            await cert.save();
        }

        const baseUrl = `${req.protocol}://${req.get('host')}`;
        const qrImage = await QRCode.toDataURL(`${baseUrl}/verify?cert=${cert.certId}`);

        const doc = new PDFDocument({ margin: 50, size: 'A4' });
        res.setHeader('Content-disposition', `attachment; filename=Handover_${orderNumber}.pdf`);
        res.setHeader('Content-type', 'application/pdf');
        doc.pipe(res);

        generatePremiumHandoverLayout(doc, cert, qrImage);
    } catch (e) { res.status(500).send("Error generating PDF"); }
});

// ==========================================
// 📧 2. EMAIL NEW HANDOVER DIRECTLY
// ==========================================
app.post('/api/admin/email-handover', checkAuth, async (req, res) => {
    try {
        const { orderNumber, clientName, projectName, deliveryDate, supportDate, liveLink, remarks } = req.body;

        const order = await Order.findOne({ orderId: orderNumber });
        if (!order || !order.email) return res.json({ success: false, message: "Email not found for this Order!" });

        let cert = await Handover.findOne({ orderNumber: orderNumber });
        if (cert) {
            cert.clientName = clientName;
            cert.projectName = projectName;
            cert.deliveryDate = deliveryDate;
            cert.supportDate = supportDate;
            cert.liveLink = liveLink;
            cert.remarks = remarks;
            await cert.save();
        } else {
            const certId = "VIBE-CERT-" + Math.floor(100000 + Math.random() * 900000);
            cert = new Handover({ certId, orderNumber, clientName, projectName, deliveryDate, supportDate, liveLink, remarks });
            await cert.save();
        }

        const baseUrl = `${req.protocol}://${req.get('host')}`;
        const qrImage = await QRCode.toDataURL(`${baseUrl}/verify?cert=${cert.certId}`);

        const doc = new PDFDocument({ margin: 50, size: 'A4' });
        let buffers = [];
        doc.on('data', buffers.push.bind(buffers));
        doc.on('end', async () => {
            let pdfData = Buffer.concat(buffers);
            let mailOptions = {
                from: process.env.EMAIL_USER,
                to: order.email,
                subject: `Project Delivered! Your Handover Certificate - ${projectName}`,
                text: `Hi ${clientName},\n\nYour project "${projectName}" has been successfully delivered!\n\nPlease find your Official Project Handover Certificate attached to this email.\n\nLive Link: ${liveLink}\n\nThank you for trusting VibeSphere Media.\n\nRegards,\nTeam VibeSphere`,
                attachments: [{ filename: `VibeSphere-Handover-${orderNumber}.pdf`, content: pdfData }]
            };
            // --- WhatsApp Handover Certificate ---
            try {
                if (order.phone) {
                    let cleaned = order.phone.toString().replace(/\D/g, '');
                    if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
                    if (cleaned.length === 10) cleaned = '91' + cleaned;
                    const alertMsg = `🎓 Project Handover Successful!\n\nHi ${clientName}, congratulations! Your project ${projectName} is now fully live and successfully handed over to you. You can check it out here: ${liveLink}\n\nYour official Handover Certificate is attached below. Thank you for choosing VibeSphere Media!`;
                    whatsappApi.sendDocumentMessage(cleaned, pdfData, `VibeSphere-Handover-${orderNumber}.pdf`, alertMsg);
                    console.log(`✅ Handover Certificate PDF dispatched to ${cleaned}`);
                }
            } catch (waErr) {
                console.error('WhatsApp Handover Error:', waErr);
            }

            try { transporter.sendMail(mailOptions).catch(err => console.error('Background Email Error:', err)); } catch(e) {}
            res.json({ success: true, message: `Handover Certificate sent to ${order.email}` });
        });

        generatePremiumHandoverLayout(doc, cert, qrImage);
    } catch (e) { res.status(500).json({ success: false, message: "Error" }); }
});

// ==========================================
// 📥 3. RE-DOWNLOAD SAVED CERTIFICATE
// ==========================================
app.get('/api/admin/download-saved-handover/:id', async (req, res) => {
    try {
        const cert = await Handover.findById(req.params.id);
        if (!cert) return res.status(404).send("Certificate Not Found");

        const baseUrl = `${req.protocol}://${req.get('host')}`;
        const qrImage = await QRCode.toDataURL(`${baseUrl}/verify?cert=${cert.certId}`);

        const doc = new PDFDocument({ margin: 50, size: 'A4' });
        res.setHeader('Content-disposition', `attachment; filename=Handover_${cert.orderNumber}.pdf`);
        res.setHeader('Content-type', 'application/pdf');
        doc.pipe(res);

        generatePremiumHandoverLayout(doc, cert, qrImage);
    } catch (e) { res.status(500).send("Error downloading PDF"); }
});

// ==========================================
// 📧 4. RE-EMAIL SAVED CERTIFICATE
// ==========================================
app.post('/api/admin/re-email-handover/:id', checkAuth, async (req, res) => {
    try {
        const cert = await Handover.findById(req.params.id);
        if (!cert) return res.json({ success: false, message: "Certificate not found!" });
        // Line ~1269 ke baad add karo (cert fetch hone ke baad):
        const { projectName, clientName, liveLink, orderNumber } = cert;

        const order = await Order.findOne({ orderId: cert.orderNumber });
        if (!order || !order.email) return res.json({ success: false, message: "Client email not found in Orders!" });

        const baseUrl = `${req.protocol}://${req.get('host')}`;
        const qrImage = await QRCode.toDataURL(`${baseUrl}/verify?cert=${cert.certId}`);

        const doc = new PDFDocument({ margin: 50, size: 'A4' });
        let buffers = [];
        doc.on('data', buffers.push.bind(buffers));

        doc.on('end', async () => {
            let pdfData = Buffer.concat(buffers);
            let mailOptions = {
                from: process.env.EMAIL_USER,
                to: order.email,
                subject: `Project Delivered! Your Handover Certificate - ${projectName}`,
                text: `Hi ${clientName},\n\nYour project "${projectName}" has been successfully delivered!\n\nPlease find your Official Project Handover Certificate attached to this email.\n\nLive Link: ${liveLink}\n\nThank you for trusting VibeSphere Media.\n\nRegards,\nTeam VibeSphere`,
                attachments: [{ filename: `VibeSphere-Handover-${orderNumber}.pdf`, content: pdfData }]
            };
            // --- WhatsApp Re-Email Handover ---
            try {
                if (order.phone) {
                    let cleaned = order.phone.toString().replace(/\D/g, '');
                    if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
                    if (cleaned.length === 10) cleaned = '91' + cleaned;
                    const alertMsg = `📄 Handover Certificate Copy - VibeSphere Media\n\nHi ${clientName}, here is a digital copy of your official Handover Certificate for the project ${projectName} (Order #${orderNumber}) as requested. Attached below.`;
                    whatsappApi.sendDocumentMessage(cleaned, pdfData, `VibeSphere-Handover-${orderNumber}.pdf`, alertMsg);
                    console.log(`✅ Re-sent Handover Certificate PDF dispatched to ${cleaned}`);
                }
            } catch (waErr) {
                console.error('WhatsApp Re-Email Handover Error:', waErr);
            }

            try { transporter.sendMail(mailOptions).catch(err => console.error('Background Email Error:', err)); } catch(e) {}
            res.json({ success: true, message: `Certificate resent to ${order.email}` });
        });

        generatePremiumHandoverLayout(doc, cert, qrImage);
    } catch (e) { res.status(500).json({ success: false, message: "Server error" }); }
});

// ==========================================
// 🟢 HELPER FUNCTION FOR PDF DESIGN
// ==========================================
function generatePremiumHandoverLayout(doc, cert, qrImage) {
    const dDate = cert.deliveryDate ? new Date(cert.deliveryDate).toLocaleDateString() : new Date().toLocaleDateString();
    const sDate = cert.supportDate ? new Date(cert.supportDate).toLocaleDateString() : 'N/A';
    const lLink = cert.liveLink || 'N/A';
    const rMarks = cert.remarks || 'No additional remarks.';

    doc.font('Helvetica-Bold').fontSize(8).fillColor('#94a3b8').text('CONFIDENTIAL DOCUMENT  |  CLIENT COPY  |  VER 1.0.0', 50, 25);
    try { if (fs.existsSync(path.join(__dirname, 'public', 'icon.png'))) doc.image(path.join(__dirname, 'public', 'icon.png'), 50, 45, { width: 165 }); } catch (e) { }

    doc.font('Helvetica').fontSize(10).fillColor('#555555')

        .text('support@vibespheremedia.in', 50, 110)
        .text('www.vibespheremedia.in', 50, 125)
        .text('', 50, 140);


    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(24).text('PROJECT', 300, 45, { align: 'right' });
    doc.text('HANDOVER', 300, 70, { align: 'right' });
    doc.fillColor('#64748b').font('Helvetica').fontSize(10).text('Official Delivery & Sign-off Document', 300, 98, { align: 'right' });

    doc.roundedRect(360, 115, 185, 22, 4).fill('#f8fafc');
    doc.fillColor('#10b981').font('Helvetica-Bold').fontSize(10).text(`CERT ID: ${cert.certId}`, 360, 122, { align: 'center', width: 185 });
    doc.moveTo(50, 150).lineTo(545, 150).strokeColor('#f1f5f9').lineWidth(2).stroke();

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(12).text('Project Details', 50, 170);
    doc.roundedRect(50, 190, 495, 110, 8).fillAndStroke('#ffffff', '#e2e8f0');

    let rowY = 210;
    doc.fillColor('#64748b').font('Helvetica').fontSize(10).text('Order Number:', 70, rowY);
    doc.fillColor('#0f172a').font('Helvetica-Bold').text(cert.orderNumber, 170, rowY);
    doc.fillColor('#64748b').font('Helvetica').text('Client Name:', 70, rowY + 20);
    doc.fillColor('#0f172a').font('Helvetica-Bold').text(cert.clientName, 170, rowY + 20);
    doc.fillColor('#64748b').font('Helvetica').text('Project Title:', 70, rowY + 40);
    doc.fillColor('#0f172a').font('Helvetica-Bold').text(cert.projectName, 170, rowY + 40);
    doc.fillColor('#64748b').font('Helvetica').text('Delivery Date:', 70, rowY + 60);
    doc.fillColor('#0f172a').font('Helvetica-Bold').text(dDate, 170, rowY + 60);
    doc.fillColor('#64748b').font('Helvetica').text('Support Valid Till:', 300, rowY + 60);
    doc.fillColor('#10b981').font('Helvetica-Bold').text(sDate, 400, rowY + 60);

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(12).text('Deliverables & Notes', 50, 320);
    doc.roundedRect(50, 340, 495, 75, 8).fillAndStroke('#ffffff', '#e2e8f0');
    doc.fillColor('#64748b').font('Helvetica').fontSize(10).text('Live Link :', 70, 360);
    doc.fillColor('#3b82f6').font('Helvetica-Bold').text(lLink, 170, 360);
    doc.fillColor('#64748b').font('Helvetica').text('Important Notes:', 70, 380);
    doc.fillColor('#0f172a').font('Helvetica').text(rMarks, 170, 380, { width: 350 });

    doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(11).text('Post-Delivery Support Terms', 50, 440);
    doc.font('Helvetica').fontSize(9).fillColor('#64748b')
        .text('1. Free technical support is valid strictly up to the date mentioned above.', 50, 460)
        .text('2. Support covers minor bug fixes. Major structural changes billed separately.', 50, 475)
        .text('3. Not responsible for third-party plugin issues or unauthorized code edits.', 50, 490);

    doc.roundedRect(50, 520, 495, 40, 6).fill('#ecfdf5');
    doc.fillColor('#047857').font('Helvetica-Bold').fontSize(9).text('Maintenance Recommendation:', 65, 530);
    doc.fillColor('#065f46').font('Helvetica').fontSize(8.5).text('We strongly recommend our monthly maintenance plan to ensure continuous security and peak performance.', 65, 542);
    // ==========================================
    // 🟢 NAYA ADD KIYA: Client Dashboard Tracker Note
    // ==========================================
    // ==========================================
    // 🟢 FIXED: Client Dashboard Tracker Note
    // ==========================================
    const trackerY = 565; // Fixed Y position for Handover PDF
    doc.rect(50, trackerY, 490, 25).fill('#f8fafc'); // Light gray SaaS box
    doc.fillColor('#475569').font('Helvetica-Bold').fontSize(9)
        .text(' Track Order History & Download Certificates at:', 60, trackerY + 8);
    doc.fillColor('#3b82f6').font('Helvetica-Bold').fontSize(9)
        .text('vibespheremedia.in/dashboard', 330, trackerY + 8);
    doc.image(qrImage, 50, 600, { width: 70 });
    doc.font('Helvetica-Bold').fontSize(10).fillColor('#0f172a').text('Scan to Verify', 50, 675, { width: 70, align: 'center' });
    doc.font('Helvetica').fontSize(8).fillColor('#3b82f6').text('vibespheremedia.in/verify', 50, 688, { width: 70, align: 'center' });

    const signX = 380;
    const signY = 590;

    try {
        doc.save();
        doc.translate(signX + 60, signY + 70); doc.rotate(-(6 + Math.random() * 5));
        const stampBlue = '#1d4ed8';
        doc.fillOpacity(0.85).strokeOpacity(0.85);
        doc.roundedRect(-75, -25, 150, 50, 4).lineWidth(2).strokeColor(stampBlue).stroke();
        doc.roundedRect(-71, -21, 142, 42, 2).lineWidth(1).strokeColor(stampBlue).stroke();
        doc.fillColor(stampBlue).font('Helvetica-Bold').fontSize(12).text('VIBESPHERE MEDIA', -75, -14, { width: 150, align: 'center' });
        doc.fillColor(stampBlue).font('Helvetica-Bold').fontSize(8).text('DELIVERED & VERIFIED', -75, 3, { width: 150, align: 'center' });
        doc.fillColor(stampBlue).font('Helvetica').fontSize(7).text(`Date: ${dDate}`, -75, 14, { width: 150, align: 'center' });
        doc.restore();
    } catch (e) { }

    doc.moveTo(50, 740).lineTo(545, 740).strokeColor('#e2e8f0').lineWidth(1).stroke();
    doc.font('Helvetica').fontSize(8).fillColor('#94a3b8').text('Thank you for trusting VibeSphere Media with your project!', 50, 750, { align: 'center', width: 495 });
    doc.end();
}
// ==========================================
// 📄 CLIENT DASHBOARD: DOWNLOAD APIS
// ==========================================

// 1. Download Invoice API
app.get('/api/download-invoice/:orderId', async (req, res) => {
    try {
        const order = await Order.findOne({ orderId: req.params.orderId });
        if (!order) return res.status(404).json({ error: "Order not found" });

        const doc = new PDFDocument({ margin: 0, size: 'A4' });
        res.setHeader('Content-disposition', `attachment; filename=Invoice_${order.orderId}.pdf`);
        res.setHeader('Content-type', 'application/pdf');
        doc.pipe(res);

        // Agar tumhara invoice function ka naam kuch aur hai toh yahan change kar lena
        if (typeof buildProfessionalInvoice === "function") {
            buildProfessionalInvoice(doc, order);
        } else {
            doc.fontSize(20).text(`VibeSphere Invoice - ${order.orderId}`, 50, 50);
            doc.end();
        }
    } catch (e) { res.status(500).json({ error: "Error generating invoice" }); }
});

// 2. Download Handover Certificate API
app.get('/api/download-handover/:orderId', async (req, res) => {
    try {
        const cert = await Handover.findOne({ orderNumber: req.params.orderId });

        if (!cert) {
            return res.status(404).json({ error: "Certificate not generated yet. Please contact support." });
        }

        const baseUrl = `${req.protocol}://${req.get('host')}`;
        const qrImage = await QRCode.toDataURL(`${baseUrl}/verify?cert=${cert.certId}`);

        const doc = new PDFDocument({ margin: 50, size: 'A4' });
        res.setHeader('Content-disposition', `attachment; filename=VibeSphere_Handover_${cert.orderNumber}.pdf`);
        res.setHeader('Content-type', 'application/pdf');
        doc.pipe(res);

        // Ye humara helper function hai jo premium design banata hai
        generatePremiumHandoverLayout(doc, cert, qrImage);
    } catch (e) {
        res.status(500).json({ error: "Error downloading Certificate" });
    }
});

// ==========================================
// 📩 PUBLIC: WEBSITE CONTACT FORM API
// ==========================================
app.post('/api/contact', async (req, res) => {
    try {
        const { name, email, phone, subject, message } = req.body;

        let mailOptions = {
            from: process.env.EMAIL_USER, // Tera verified system email (support@...)
            to: 'hello@vibespheremedia.in', // Leads is email par aayengi (Tu ise change bhi kar sakta hai)
            replyTo: email, // 🟢 PRO MOVE: Inbox me 'Reply' dabane par sidha client ko mail jayega!
            subject: `🔥 New Lead from Website: ${subject || name}`,
            html: `
                <div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #e2e8f0; border-radius: 8px;">
                    <h2 style="color: #6c63ff;">New Website Contact Form Submission</h2>
                    <p><strong>Name:</strong> ${name}</p>
                    <p><strong>Email:</strong> ${email}</p>
                    <p><strong>Phone:</strong> ${phone || 'Not Provided'}</p>
                    <p><strong>Subject:</strong> ${subject || 'General Inquiry'}</p>
                    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 15px 0;">
                    <p><strong>Message:</strong></p>
                    <p style="background: #f8fafc; padding: 15px; border-radius: 5px;">${message}</p>
                </div>
            `
        };

        // --- WhatsApp Admin Lead Alert ---
        try {
            let adminNumber = process.env.ADMIN_WHATSAPP_NUMBER;
            if (adminNumber) {
                let cleaned = adminNumber.toString().replace(/\D/g, '');
                if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
                if (cleaned.length === 10) cleaned = '91' + cleaned;
                const alertMsg = `🔥 New Lead Received! - VibeSphere Media\n\nA new client has submitted the contact form on the website:\n\n👤 Name: ${name}\n📧 Email: ${email}\n📱 Phone: ${phone || 'Not Provided'}\n📝 Subject: ${subject || 'General Inquiry'}\n💬 Message: ${message}\n\nReach out to them immediately!`;
                whatsappApi.sendTextMessage(cleaned, alertMsg);
            }
        } catch (waErr) {
            console.error('WhatsApp Lead Alert Error:', waErr);
        }

        try { transporter.sendMail(mailOptions).catch(err => console.error('Background Email Error:', err)); } catch(e) {}
        res.json({ success: true, message: "Thank you! Your message has been sent successfully." });
    } catch (error) {
        console.error("❌ Contact Form Error:", error);
        res.status(500).json({ success: false, message: "Oops! Something went wrong. Please try again." });
    }
});
// ==========================================
// 🧑‍💻 ADMIN: CLIENT MANAGEMENT APIs
// ==========================================

// 1. Get all registered clients (Users)
app.get('/api/admin/clients', checkAuth, async (req, res) => {
    try {
        console.log("Fetching clients from DB..."); // Terminal me check karne ke liye

        // Naya aur zyada safe database query
        const clients = await User.find().sort({ date: -1 }).select({ password: 0, resetOtp: 0 });

        console.log(`✅ Found ${clients.length} clients!`);
        res.json({ success: true, clients: clients });
    } catch (e) {
        console.error("❌ DB ERROR:", e);
        // Ab error direct frontend par dikhega
        res.json({ success: false, error: "Database Error: " + e.message });
    }
});
// 2. Admin Manually Resets Client Password (WITH EMAIL)
app.post('/api/admin/reset-client-password', checkAuth, async (req, res) => {
    try {
        const { userId, newPassword } = req.body;

        // Pehle user ko dhoondho taaki uska email aur naam mil sake
        const user = await User.findById(userId);
        if (!user) return res.json({ success: false, error: "User not found!" });

        // Naya temporary password encrypt karo aur save karo
        const hashedPassword = await bcrypt.hash(newPassword, 10);
        user.password = hashedPassword;
        await user.save();

        // 📧 Client ko Email Bhejo
        let mailOptions = {
            from: process.env.EMAIL_USER,
            to: user.email,
            subject: "🔑 Your Account Password has been Reset - VibeSphere Media",
            html: `
                <div style="font-family: 'Poppins', sans-serif; background-color: #f8fafc; padding: 40px 20px;">
                    <div style="max-width: 500px; margin: 0 auto; background-color: #ffffff; padding: 40px 30px; border-radius: 12px; box-shadow: 0 10px 30px rgba(0,0,0,0.05); text-align: center; border-top: 5px solid #f59e0b;">
                        <h2 style="color: #1e293b; margin-top: 0; font-size: 24px;">VibeSphere<span style="color: #6c63ff;">.</span></h2>
                        <h3 style="color: #475569; font-size: 16px; margin-bottom: 20px;">Security Update</h3>
                        <p style="color: #334155; font-size: 15px; text-align: left;">Hi <strong>${user.name}</strong>,</p>
                        <p style="color: #475569; font-size: 15px; text-align: left;">Your account password has been successfully reset by the VibeSphere Admin team.</p>
                        <div style="margin: 30px 0; padding: 20px; background: #fffbeb; border: 1px dashed #f59e0b; border-radius: 8px;">
                            <p style="margin: 0 0 5px 0; font-size: 13px; color: #d97706; text-transform: uppercase; font-weight: bold;">Your Temporary Password</p>
                            <h2 style="margin: 0; color: #b45309; font-size: 26px; letter-spacing: 2px;">${newPassword}</h2>
                        </div>
                        <p style="color: #dc2626; font-size: 13px; font-weight: bold;">⚠️ Please login and change this password immediately from your dashboard settings.</p>
                        <hr style="border: none; border-top: 1px solid #f1f5f9; margin: 25px 0;">
                        <p style="color: #94a3b8; font-size: 12px; margin: 0;">&copy; ${new Date().getFullYear()} VibeSphere Media. Secure Alerts.</p>
                    </div>
                </div>
            `
        };

        // --- WhatsApp Admin Force-Reset Client Password Alert ---
        try {
            if (user.phone) {
                let cleaned = user.phone.toString().replace(/\D/g, '');
                if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
                if (cleaned.length === 10) cleaned = '91' + cleaned;
                const alertMsg = `🔐 Account Security Update - VibeSphere Media\n\nHi ${user.name || 'User'}, an administrator has securely reset your account password. Your new temporary login password is:\n\n*${newPassword}*\n\nPlease log in to your dashboard and change this password immediately for safety.`;
                whatsappApi.sendTextMessage(cleaned, alertMsg);
            }
        } catch (waErr) {
            console.error('WhatsApp Force-Reset Alert Error:', waErr);
        }

        try { transporter.sendMail(mailOptions).catch(err => console.error('Email Error:', err)); } catch(e) {}

        res.json({ success: true, message: `Password updated & email sent to ${user.email}!` });
    } catch (e) {
        res.status(500).json({ success: false, error: "Failed to reset password" });
    }
});

// 3. Delete Client Permanently
app.delete('/api/admin/delete-client/:id', checkAuth, async (req, res) => {
    try {
        await User.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: "User deleted permanently." });
    } catch (e) { res.status(500).json({ success: false, error: "Delete failed" }); }
});


// 4. Ban or Unban Client (INBOX-FRIENDLY & SPAM SAFE)
app.post('/api/admin/toggle-ban-client', checkAuth, async (req, res) => {
    try {
        const { userId, isBanned } = req.body;

        // User ko dhoondho
        const user = await User.findById(userId);
        if (!user) return res.json({ success: false, error: "User not found!" });

        // Status update karo
        user.isBanned = isBanned;
        await user.save();

        // 🟢 NAYA FIX: Aggressive words ("Banned", "Suspended", "Violation") hata diye
        // 🟢 Laal (Red) rang ko hata kar Soft Orange (Alert) aur Green kar diya
        let subjectText = isBanned ? "Action Required: Account Status Update - VibeSphere" : "✅ Account Access Restored - VibeSphere";
        let topBorderColor = isBanned ? "#f59e0b" : "#10b981"; // Yellow/Orange instead of aggressive Red

        let messageBody = isBanned
            ? `<p style="color: #475569; font-size: 15px; text-align: left;">This is an automated notification regarding your VibeSphere Media account.</p>
               <div style="margin: 25px 0; padding: 15px; background: #fffbeb; border: 1px solid #fde68a; border-radius: 8px; color: #b45309; font-weight: bold; text-align: center;">Account Status: Access Restricted</div>
               <p style="color: #475569; font-size: 14px; text-align: left;">Your account access has been temporarily restricted following a system review. If you believe this is an error or need further assistance, please reply to this email to connect with our support team.</p>`

            : `<p style="color: #475569; font-size: 15px; text-align: left;">Good news! Your VibeSphere Media account access has been successfully <strong>Restored</strong>.</p>
               <div style="margin: 25px 0; padding: 15px; background: #d1fae5; border-radius: 8px; color: #059669; font-weight: bold; text-align: center;">Account Status: Active</div>
               <p style="color: #475569; font-size: 14px; text-align: left;">You can now log in to your dashboard and resume your activities. Welcome back!</p>`;

        let mailOptions = {
            from: process.env.EMAIL_USER,
            to: user.email,
            subject: subjectText,
            html: `
                <div style="font-family: 'Poppins', sans-serif; background-color: #f8fafc; padding: 40px 20px;">
                    <div style="max-width: 500px; margin: 0 auto; background-color: #ffffff; padding: 40px 30px; border-radius: 12px; box-shadow: 0 10px 30px rgba(0,0,0,0.05); text-align: left; border-top: 5px solid ${topBorderColor};">
                        <h2 style="color: #1e293b; margin-top: 0; font-size: 24px;">VibeSphere<span style="color: #6c63ff;">.</span></h2>
                        <h3 style="color: #475569; font-size: 16px; margin-bottom: 20px;">Security Notice</h3>
                        <p style="color: #334155; font-size: 15px; text-align: left;">Hi <strong>${user.name}</strong>,</p>
                        ${messageBody}
                        <hr style="border: none; border-top: 1px solid #f1f5f9; margin: 25px 0;">
                        <p style="color: #94a3b8; font-size: 12px; margin: 0; text-align: center;">&copy; ${new Date().getFullYear()} VibeSphere Media. Need help? Reply to this email.</p>
                    </div>
                </div>
            `
        };
        // --- WhatsApp Ban/Restore Alert ---
        try {
            if (user.phone) {
                let cleaned = user.phone.toString().replace(/\D/g, '');
                if (cleaned.startsWith('0')) cleaned = cleaned.substring(1);
                if (cleaned.length === 10) cleaned = '91' + cleaned;
                const alertMsg = isBanned 
                    ? `⚠️ Account Status Alert - VibeSphere Media\n\nHi ${user.name || 'User'}, we regret to inform you that your VibeSphere Media account has been suspended due to a violation of our terms of service. If you believe this is a mistake, please contact support.`
                    : `✅ Account Restored - VibeSphere Media\n\nHi ${user.name || 'User'}, great news! Your VibeSphere Media account has been fully restored and activated. You can now log in to your dashboard normally.`;
                whatsappApi.sendTextMessage(cleaned, alertMsg);
            }
        } catch (waErr) {
            console.error('WhatsApp Ban/Restore Alert Error:', waErr);
        }

        try { transporter.sendMail(mailOptions).catch(err => console.error('Email Error:', err)); } catch(e) {}

        res.json({ success: true, message: isBanned ? "User Restricted & Notified 🚫" : "User Restored & Notified ✅" });
    } catch (e) { res.status(500).json({ success: false, error: "Status update failed" }); }
});

// 5. Get Client Wallet details & transaction history
app.get('/api/admin/clients/:id/wallet', checkAuth, async (req, res) => {
    try {
        const user = await User.findById(req.params.id).select('walletBalance walletId walletStatus name email');
        if (!user) return res.status(404).json({ success: false, error: "User not found!" });

        const transactions = await Transaction.find({ userId: req.params.id }).sort({ createdAt: -1 });

        res.json({
            success: true,
            wallet: {
                walletBalance: user.walletBalance || 0,
                walletId: user.walletId || null,
                walletStatus: user.walletStatus || 'Active',
                name: user.name,
                email: user.email
            },
            transactions
        });
    } catch (e) {
        console.error("❌ Get Wallet Error:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// 6. Manual Balance Adjustment
app.post('/api/admin/clients/:id/wallet/adjust', checkAuth, async (req, res) => {
    try {
        const { amount, type, description, allowNegative } = req.body;
        const adjustAmount = Number(amount);

        if (isNaN(adjustAmount) || adjustAmount <= 0) {
            return res.status(400).json({ success: false, error: "Invalid amount. Must be a positive number." });
        }

        if (type !== 'Credit' && type !== 'Debit') {
            return res.status(400).json({ success: false, error: "Invalid transaction type. Must be 'Credit' or 'Debit'." });
        }

        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ success: false, error: "User not found!" });

        if (type === 'Credit') {
            user.walletBalance = (user.walletBalance || 0) + adjustAmount;
        } else if (type === 'Debit') {
            if (!allowNegative && (user.walletBalance || 0) - adjustAmount < 0) {
                return res.status(400).json({ success: false, error: "Insufficient wallet balance." });
            }
            user.walletBalance = (user.walletBalance || 0) - adjustAmount;
        }

        // Create and save Transaction
        const txn = new Transaction({
            userId: user._id,
            type,
            amount: adjustAmount,
            description: description || `Manual ${type} adjustment`,
            status: 'Success'
        });
        await txn.save();

        await user.save();

        res.json({
            success: true,
            message: "Wallet balance adjusted successfully.",
            walletBalance: user.walletBalance,
            transaction: txn
        });
    } catch (e) {
        console.error("❌ Wallet Adjustment Error:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// 7. Update Wallet Status
app.patch('/api/admin/clients/:id/wallet/status', checkAuth, async (req, res) => {
    try {
        const { walletStatus } = req.body;

        if (!['Active', 'Frozen', 'Hold'].includes(walletStatus)) {
            return res.status(400).json({ success: false, error: "Invalid wallet status. Must be 'Active', 'Frozen', or 'Hold'." });
        }

        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ success: false, error: "User not found!" });

        user.walletStatus = walletStatus;
        await user.save();

        res.json({
            success: true,
            message: `Wallet status updated to ${walletStatus} successfully.`,
            walletStatus: user.walletStatus
        });
    } catch (e) {
        console.error("❌ Update Wallet Status Error:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// 8. Update Client Profile Details
app.patch('/api/admin/clients/:id', checkAuth, async (req, res) => {
    try {
        const { name, email, phone } = req.body;
        const user = await User.findById(req.params.id);
        if (!user) return res.status(404).json({ success: false, error: "User not found!" });

        if (email && email.toLowerCase().trim() !== user.email.toLowerCase().trim()) {
            const existing = await User.findOne({ email: email.toLowerCase().trim() });
            if (existing) {
                return res.status(400).json({ success: false, error: "Email is already taken by another user." });
            }
            user.email = email.toLowerCase().trim();
        }

        if (name) user.name = name.trim();
        if (phone !== undefined) user.phone = phone.trim();

        await user.save();

        res.json({
            success: true,
            message: "Client profile updated successfully.",
            user: {
                _id: user._id,
                name: user.name,
                email: user.email,
                phone: user.phone
            }
        });
    } catch (e) {
        console.error("❌ Update Client Error:", e);
        res.status(500).json({ success: false, error: e.message });
    }
});

// ==========================================
// 🟢 WHATSAPP ADMIN APIS & DISPATCHER
// ==========================================

// Global variable to store live pairing code for UI
let livePairingCode = null;

// Utility: Dispatch targeted messages based on Notification Preferences
async function sendTargetedMessage(eventType, messageText, pdfData = null, pdfName = 'Document.pdf') {
    try {
        const settings = await SystemSettings.findOne();
        if (!settings || !settings.isWhatsAppEnabled) {
            console.log(`🔕 WhatsApp Disabled. Skipping ${eventType} dispatch.`);
            return;
        }

        // Find applicable Staff
        const staffList = await Staff.find({
            notificationPreferences: eventType,
            whatsappNumber: { $exists: true, $ne: '' }
        });

        // Find applicable Groups
        const groupList = await WhatsAppGroup.find({
            notificationPreferences: eventType,
            isActive: true
        });

        // Find applicable Custom Contacts
        const customContactList = await WhatsAppContact.find({
            notificationPreferences: eventType,
            isActive: true
        });

        // Collect all target JIDs
        const targets = [];
        staffList.forEach(s => {
            let num = s.whatsappNumber.replace(/[^0-9]/g, '');
            if (!num.endsWith('@s.whatsapp.net')) num += '@s.whatsapp.net';
            targets.push(num);
        });
        groupList.forEach(g => {
            targets.push(g.groupId); // Groups should already have @g.us
        });
        customContactList.forEach(c => {
            let num = c.phoneNumber.replace(/[^0-9]/g, '');
            if (!num.endsWith('@s.whatsapp.net')) num += '@s.whatsapp.net';
            targets.push(num);
        });

        if (targets.length === 0) return;

        console.log(`📤 Dispatching ${eventType} to ${targets.length} targets...`);

        for (const jid of targets) {
            try {
                if (pdfData) {
                    await whatsappApi.sendDocumentMessage(jid, pdfData, pdfName, messageText);
                    console.log(`✅ Document + Message dispatched to JID: ${jid}`);
                } else {
                    await whatsappApi.sendTextMessage(jid, messageText);
                    console.log(`✅ Message dispatched to JID: ${jid}`);
                }
            } catch (err) {
                console.error(`❌ Failed to dispatch to ${jid}:`, err.message);
            }
        }
    } catch (error) {
        console.error("❌ sendTargetedMessage Error:", error);
    }
}

// API: Get WhatsApp Status & Live Pairing Code
app.get('/api/admin/whatsapp/status', checkAuth, async (req, res) => {
    try {
        const settings = await SystemSettings.findOne() || { isWhatsAppEnabled: false };
        const whatsappApi = require('./utils/whatsappApi');
        let isConnected = false;
        if (settings.isWhatsAppEnabled) {
            const status = await whatsappApi.getSessionStatus();
            isConnected = status.success && status.data && status.data.status === 'ready';
        }
        res.json({
            success: true,
            isWhatsAppEnabled: settings.isWhatsAppEnabled,
            isConnected,
            pairingCode: null
        });
    } catch (e) {
        res.status(500).json({ success: false, error: "Server error" });
    }
});

// API: Toggle WhatsApp Engine
app.post('/api/admin/whatsapp/toggle', checkAuth, async (req, res) => {
    try {
        const { isEnabled } = req.body;
        let settings = await SystemSettings.findOne();
        if (!settings) {
            settings = new SystemSettings({ isWhatsAppEnabled: isEnabled });
        } else {
            settings.isWhatsAppEnabled = isEnabled;
        }
        await settings.save();
        res.json({ success: true, isWhatsAppEnabled: isEnabled });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// API: Sync WhatsApp Groups
app.post('/api/admin/whatsapp/sync-groups', checkAuth, async (req, res) => {
    try {
        res.json({ success: true, groups: [] }); // Sync groups via OpenWA not yet fully implemented
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// API: Get All WhatsApp Groups
app.get('/api/admin/whatsapp/groups', checkAuth, async (req, res) => {
    try {
        const groups = await WhatsAppGroup.find();
        res.json({ success: true, groups });
    } catch (e) {
        res.status(500).json({ success: false, error: "Server error" });
    }
});

// API: Update Group Preferences
app.post('/api/admin/whatsapp/groups/:id/preferences', checkAuth, async (req, res) => {
    try {
        const { notificationPreferences, isActive } = req.body;
        const group = await WhatsAppGroup.findById(req.params.id);
        if (!group) return res.status(404).json({ success: false, error: "Group not found." });

        if (Array.isArray(notificationPreferences)) {
            group.notificationPreferences = notificationPreferences;
        }
        if (isActive !== undefined) {
            group.isActive = isActive;
        }

        await group.save();
        res.json({ success: true, group });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// API: Get All Custom Contacts
app.get('/api/admin/whatsapp/contacts', checkAuth, async (req, res) => {
    try {
        const contacts = await WhatsAppContact.find();
        res.json({ success: true, contacts });
    } catch (e) {
        res.status(500).json({ success: false, error: "Server error" });
    }
});

// API: Add a Custom Contact
app.post('/api/admin/whatsapp/contacts', checkAuth, async (req, res) => {
    try {
        const { name, phoneNumber, notificationPreferences } = req.body;
        let cleanedPhone = phoneNumber.replace(/[^0-9]/g, '');
        
        let existing = await WhatsAppContact.findOne({ phoneNumber: cleanedPhone });
        if (existing) return res.status(400).json({ success: false, error: "Phone number already added." });

        const newContact = new WhatsAppContact({
            name,
            phoneNumber: cleanedPhone,
            notificationPreferences: notificationPreferences || []
        });
        await newContact.save();
        res.json({ success: true, contact: newContact });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// API: Update Custom Contact Preferences
app.put('/api/admin/whatsapp/contacts/:id/preferences', checkAuth, async (req, res) => {
    try {
        const { notificationPreferences, isActive } = req.body;
        const contact = await WhatsAppContact.findById(req.params.id);
        if (!contact) return res.status(404).json({ success: false, error: "Contact not found." });

        if (Array.isArray(notificationPreferences)) {
            contact.notificationPreferences = notificationPreferences;
        }
        if (isActive !== undefined) {
            contact.isActive = isActive;
        }

        await contact.save();
        res.json({ success: true, contact });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

// API: Delete a Custom Contact
app.delete('/api/admin/whatsapp/contacts/:id', checkAuth, async (req, res) => {
    try {
        await WhatsAppContact.findByIdAndDelete(req.params.id);
        res.json({ success: true, message: "Contact deleted." });
    } catch (e) {
        res.status(500).json({ success: false, error: e.message });
    }
});

 
// --- 404 Handler (UPDATED) ---
app.use((req, res, next) => {
    // Agar API route nahi hai, toh 404 page dikhao
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
        res.status(404).sendFile(path.join(__dirname, 'public', '404.html'));
    } else {
        // Agar API route galat hai toh JSON error do
        res.status(404).json({ error: "API Route Not Found" });
    }
});

// ==========================================
// ⏱️ AUTOMATED SMM DRIP FEED WORKER
// ==========================================
function startDripFeedWorker() {
    console.log("⏱️ Drip Feed worker initialized. Checking for scheduled runs every 2 minutes.");

    const checkAndProcess = async () => {
        try {
            const now = new Date();
            // Find active SMM orders with remaining runs and due run times
            const orders = await Order.find({
                orderType: 'smm',
                isDripFeed: true,
                remainingRuns: { $gt: 0 },
                nextRunAt: { $lte: now }
            });

            if (orders.length > 0) {
                console.log(`⏱️ Drip Feed Worker: Found ${orders.length} orders to process.`);

                for (const order of orders) {
                    try {
                        // Simulate or trigger delivery action for this run
                        order.remainingRuns -= 1;

                        console.log(`⚡ Drip Feed Run: Processing sub-run for order ${order.orderId}. Quantity: ${order.quantityPerRun}. Runs left: ${order.remainingRuns}`);

                        if (order.remainingRuns > 0) {
                            // Schedule next run
                            const intervalMs = order.interval * 60 * 1000;
                            order.nextRunAt = new Date(Date.now() + intervalMs);
                            order.workStatus = 'In Progress';
                            order.status = 'In Progress';
                            console.log(`📅 Order ${order.orderId} rescheduled next run for: ${order.nextRunAt}`);
                        } else {
                            // Completed all runs
                            order.nextRunAt = null;
                            order.workStatus = 'Completed';
                            order.status = 'Completed';
                            console.log(`🏁 Order ${order.orderId} has completed all drip feed runs!`);
                        }

                        await order.save();
                    } catch (orderErr) {
                        console.error(`❌ Drip Feed Worker: Error processing order ${order.orderId}:`, orderErr);
                    }
                }
            }
        } catch (err) {
            console.error("❌ Drip Feed Worker Error:", err);
        }
    };

    // Run once immediately on connection
    checkAndProcess();

    // Then run every 2 minutes
    setInterval(checkAndProcess, 2 * 60 * 1000);
}

server.listen(PORT, () => {
    console.log(`🚀 Live Server Running on http://localhost:${PORT}`);

    // 🟢 Migration: Fix double-prefixed meetings (Background)
    (async () => {
        try {
            const Meeting = mongoose.model('Meeting');
            // Find meetings with double prefix OR uppercase letters in the room part
            const meetings = await Meeting.find({
                $or: [
                    { roomName: /vpaas-magic-cookie-vpaas-magic-cookie-/ },
                    { roomName: /[A-Z]/ } // Anything with uppercase
                ]
            });
            if (meetings.length > 0) {
                console.log(`🛠️ Fixing ${meetings.length} legacy broken meeting links...`);
                for (const m of meetings) {
                    // Fix double prefix AND ensure lowercase
                    let fixed = m.roomName.replace('vpaas-magic-cookie-vpaas-magic-cookie-', 'vpaas-magic-cookie-');
                    fixed = fixed.toLowerCase();

                    if (m.roomName !== fixed) {
                        m.roomName = fixed;
                        await m.save();
                    }
                }
                console.log("✅ Room names migration complete.");
            }
        } catch (e) {
            console.error('Migration error:', e.message);
        }
    })();
});
