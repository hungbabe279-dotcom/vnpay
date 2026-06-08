// ============================================================
// server.js – VNPAY Integration Backend
// Nhóm 2 – Môn Thương mại điện tử
// ============================================================

const express = require('express');
const crypto = require('crypto');
const qs = require('qs');
const path = require('path');
require('dotenv').config();

const app = express();

// ─── Middleware ───────────────────────────────────────────────
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));
app.set('trust proxy', true); // Lấy IP thực qua proxy/Ngrok

// ─── VNPAY Config (đọc từ file .env) ─────────────────────────
const vnpConfig = {
    tmnCode:    process.env.VNP_TMNCODE    || 'YOUR_TMNCODE',
    hashSecret: process.env.VNP_HASHSECRET || 'YOUR_HASHSECRET',
    paymentUrl: 'https://sandbox.vnpayment.vn/paymentv2/vpcpay.html',
    returnUrl:  process.env.VNP_RETURNURL  || 'http://localhost:3000/payment/return',
};

// ─── Helper Functions ─────────────────────────────────────────

/**
 * Định dạng ngày theo chuẩn VNPAY: YYYYMMDDHHmmss
 */
function formatVnpDate(date) {
    const pad = (n) => String(n).padStart(2, '0');
    return (
        date.getFullYear() +
        pad(date.getMonth() + 1) +
        pad(date.getDate()) +
        pad(date.getHours()) +
        pad(date.getMinutes()) +
        pad(date.getSeconds())
    );
}

/**
 * Sắp xếp và URL-encode object theo đúng chuẩn VNPAY
 * Tham khảo: VNPAY official Node.js demo
 * - encodeURIComponent từng key và value
 * - Sort theo tên key đã encode
 * - Thay %20 bằng + cho value
 */
function sortObject(obj) {
    const sorted = {};
    const keys = [];
    for (const key in obj) {
        if (obj.hasOwnProperty(key)) {
            keys.push(encodeURIComponent(key));
        }
    }
    keys.sort();
    for (const key of keys) {
        sorted[key] = encodeURIComponent(obj[decodeURIComponent(key)]).replace(/%20/g, '+');
    }
    return sorted;
}

/**
 * Tạo chữ ký HMAC-SHA512 cho tham số VNPAY
 * @param {Object} params - Các tham số cần ký (không bao gồm vnp_SecureHash)
 * @param {string} secret - Khóa bí mật vnp_HashSecret
 * @returns {string} - Chữ ký dạng hex lowercase
 */
function createSecureHash(params, secret) {
    const sorted = sortObject(params);
    const signData = qs.stringify(sorted, { encode: false });
    return crypto
        .createHmac('sha512', secret)
        .update(Buffer.from(signData, 'utf-8'))
        .digest('hex');
}

// ─── Routes ──────────────────────────────────────────────────

/**
 * POST /create-payment
 * Nhận thông tin đơn hàng → tạo VNPAY Payment URL → trả về URL
 */
app.post('/create-payment', (req, res) => {
    try {
        const { amount, orderInfo } = req.body;

        // Validate số tiền
        const parsedAmount = parseInt(amount);
        if (!parsedAmount || isNaN(parsedAmount) || parsedAmount < 5000) {
            return res.status(400).json({ error: 'Số tiền không hợp lệ (tối thiểu 5,000đ)' });
        }
        if (parsedAmount > 100_000_000) {
            return res.status(400).json({ error: 'Số tiền tối đa là 100,000,000đ' });
        }

        const now = new Date();
        const createDate = formatVnpDate(now);
        const txnRef = Date.now().toString(); // Mã đơn hàng unique theo timestamp

        // Lấy IP client (xử lý cả IPv6 loopback)
        const rawIp = req.ip || req.connection.remoteAddress || '127.0.0.1';
        const ipAddr = rawIp.replace('::ffff:', '') || '127.0.0.1';

        // ─── Xây dựng tham số VNPAY ────────────────────────────
        const vnpParams = {
            vnp_Version:    '2.1.0',
            vnp_Command:    'pay',
            vnp_TmnCode:    vnpConfig.tmnCode,
            vnp_Locale:     'vn',
            vnp_CurrCode:   'VND',
            vnp_TxnRef:     txnRef,
            vnp_OrderInfo:  orderInfo || `Thanh toan don hang ${txnRef}`,
            vnp_OrderType:  'other',
            vnp_Amount:     parsedAmount * 100,     // VNPAY dùng đơn vị x100
            vnp_ReturnUrl:  vnpConfig.returnUrl,
            vnp_IpAddr:     ipAddr,
            vnp_CreateDate: createDate,
        };

        // ─── Ký và tạo Payment URL ─────────────────────────────
        const sorted = sortObject(vnpParams);
        const signData = qs.stringify(sorted, { encode: false });
        const secureHash = crypto
            .createHmac('sha512', vnpConfig.hashSecret)
            .update(Buffer.from(signData, 'utf-8'))
            .digest('hex');

        sorted['vnp_SecureHash'] = secureHash;

        const paymentUrl =
            vnpConfig.paymentUrl + '?' + qs.stringify(sorted, { encode: false });

        console.log(`\n[CREATE] TxnRef: ${txnRef} | Amount: ${parsedAmount.toLocaleString('vi-VN')}đ | IP: ${ipAddr}`);

        res.json({ url: paymentUrl, txnRef });

    } catch (err) {
        console.error('[CREATE] Error:', err.message);
        res.status(500).json({ error: 'Lỗi server khi tạo thanh toán' });
    }
});

/**
 * GET /payment/return  (Return URL)
 * VNPAY redirect trình duyệt người dùng về đây sau khi thanh toán
 * Dùng để: hiển thị kết quả cho người dùng
 * ⚠️ Không đáng tin cậy 100% – người dùng có thể tắt trình duyệt trước khi redirect
 */
app.get('/payment/return', (req, res) => {
    const vnpParams = { ...req.query };
    const receivedHash = vnpParams['vnp_SecureHash'];

    // Xoá hash khỏi params trước khi verify
    delete vnpParams['vnp_SecureHash'];
    delete vnpParams['vnp_SecureHashType'];

    // Tính lại hash từ dữ liệu nhận được
    const expectedHash = createSecureHash(vnpParams, vnpConfig.hashSecret);

    const responseCode = req.query['vnp_ResponseCode'];
    const txnRef = req.query['vnp_TxnRef'];

    if (receivedHash === expectedHash) {
        // Chữ ký hợp lệ
        console.log(`[RETURN] ✅ Valid | TxnRef: ${txnRef} | Code: ${responseCode}`);

        // Redirect sang trang hiển thị kết quả với toàn bộ params
        res.redirect('/result.html?' + qs.stringify(req.query, { encode: false }));
    } else {
        // Chữ ký không khớp → Nghi ngờ giả mạo
        console.warn(`[RETURN] ❌ Invalid hash! TxnRef: ${txnRef}`);
        res.redirect('/result.html?vnp_ResponseCode=97&error=invalid_signature');
    }
});

/**
 * GET /payment/ipn  (IPN URL – Webhook)
 * VNPAY server gọi trực tiếp vào đây để thông báo kết quả giao dịch
 * Dùng để: cập nhật database – ĐÁNG TIN CẬY (hoạt động kể cả khi người dùng mất mạng)
 */
app.get('/payment/ipn', (req, res) => {
    const vnpParams = { ...req.query };
    const receivedHash = vnpParams['vnp_SecureHash'];

    delete vnpParams['vnp_SecureHash'];
    delete vnpParams['vnp_SecureHashType'];

    const expectedHash = createSecureHash(vnpParams, vnpConfig.hashSecret);

    if (receivedHash !== expectedHash) {
        console.warn('[IPN] ❌ Invalid signature – Possible tampering!');
        // PHẢI trả về JSON cho VNPAY (không trả về HTML)
        return res.status(200).json({ RspCode: '97', Message: 'Fail checksum' });
    }

    const txnRef     = req.query['vnp_TxnRef'];
    const responseCode = req.query['vnp_ResponseCode'];
    const amount     = parseInt(req.query['vnp_Amount'] || '0') / 100;
    const bankCode   = req.query['vnp_BankCode'];
    const transNo    = req.query['vnp_TransactionNo'];

    console.log(`[IPN] ✅ Valid | TxnRef: ${txnRef} | Code: ${responseCode} | Amount: ${amount.toLocaleString('vi-VN')}đ | Bank: ${bankCode} | TransNo: ${transNo}`);

    if (responseCode === '00') {
        // ✅ Giao dịch thành công
        // TODO: Cập nhật trạng thái đơn hàng trong Database
        // await db.orders.update({ status: 'PAID' }, { where: { id: txnRef } });
        console.log(`[IPN] 💰 Order ${txnRef} → PAID`);
    } else {
        // ❌ Giao dịch thất bại
        // await db.orders.update({ status: 'FAILED' }, { where: { id: txnRef } });
        console.log(`[IPN] 🚫 Order ${txnRef} → FAILED (Code: ${responseCode})`);
    }

    // BẮTBUỘC: Trả về 200 + JSON xác nhận để VNPAY biết đã nhận
    // Nếu không trả về, VNPAY sẽ retry liên tục
    return res.status(200).json({ RspCode: '00', Message: 'Confirm Success' });
});

// ─── Start Server ──────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log('\n╔══════════════════════════════════════════════╗');
    console.log('║      VNPAY Integration – Nhóm 2 TMDT        ║');
    console.log('╚══════════════════════════════════════════════╝');
    console.log(`\n🚀 Server: http://localhost:${PORT}`);
    console.log(`🏪 TmnCode: ${vnpConfig.tmnCode}`);
    console.log(`🔗 Return URL: ${vnpConfig.returnUrl}`);
    console.log('\n📋 Hướng dẫn test:');
    console.log('   1. Mở http://localhost:' + PORT);
    console.log('   2. Nhấn "Thanh toán qua VNPAY"');
    console.log('   3. Dùng thẻ test NCB: 9704198526191432198');
    console.log('   4. OTP: 123456\n');
});
