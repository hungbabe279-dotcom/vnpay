// ============================================================
// result.js – Logic trang kết quả (result.html)
// TechStore VNPAY Integration – Nhóm 2 TMDT
// ============================================================

'use strict';

/* ── VNPAY Response Code Descriptions ───────────────────── */
const RESPONSE_CODES = {
    '00': 'Giao dịch thành công',
    '07': 'Trừ tiền thành công, giao dịch bị nghi ngờ (liên quan tới lừa đảo, giao dịch bất thường)',
    '09': 'Giao dịch không thành công do: Thẻ/Tài khoản của khách hàng chưa đăng ký dịch vụ InternetBanking',
    '10': 'Giao dịch không thành công do: Khách hàng xác thực thông tin thẻ/tài khoản không đúng quá 3 lần',
    '11': 'Giao dịch không thành công do: Đã hết hạn chờ thanh toán',
    '12': 'Giao dịch không thành công do: Thẻ/Tài khoản của khách hàng bị khóa',
    '13': 'Giao dịch không thành công do Quý khách nhập sai mật khẩu xác thực giao dịch (OTP)',
    '24': 'Giao dịch không thành công do: Khách hàng hủy giao dịch',
    '51': 'Giao dịch không thành công do: Tài khoản của quý khách không đủ số dư để thực hiện giao dịch',
    '65': 'Giao dịch không thành công do: Tài khoản của Quý khách đã vượt quá hạn mức giao dịch trong ngày',
    '70': 'Giao dịch không thành công do: Ngân hàng từ chối giao dịch',
    '75': 'Ngân hàng thanh toán đang bảo trì',
    '79': 'Giao dịch không thành công do: KH nhập sai mật khẩu thanh toán quá số lần quy định',
    '97': 'Chữ ký không hợp lệ – Dữ liệu có thể bị giả mạo',
    '99': 'Lỗi không xác định',
};

/* ── Field Display Labels ────────────────────────────────── */
const FIELD_LABELS = {
    vnp_TxnRef:          'Mã đơn hàng',
    vnp_Amount:          'Số tiền',
    vnp_BankCode:        'Ngân hàng thanh toán',
    vnp_BankTranNo:      'Mã giao dịch ngân hàng',
    vnp_TransactionNo:   'Mã giao dịch VNPAY',
    vnp_PayDate:         'Thời gian thanh toán',
    vnp_ResponseCode:    'Mã phản hồi',
    vnp_TransactionStatus: 'Trạng thái giao dịch',
    vnp_CardType:        'Loại thẻ',
    vnp_OrderInfo:       'Nội dung đơn hàng',
};

/* ── Helpers ─────────────────────────────────────────────── */

/**
 * Format VNPAY amount (x100) → "36,990,000 ₫"
 */
function formatAmount(raw) {
    const amount = parseInt(raw || '0') / 100;
    return new Intl.NumberFormat('vi-VN', {
        style: 'currency',
        currency: 'VND',
    }).format(amount);
}

/**
 * Format VNPAY date string "YYYYMMDDHHmmss" → "14:25:36 ngày 05/06/2025"
 */
function formatPayDate(raw) {
    if (!raw || raw.length < 14) return raw || '–';
    const y  = raw.slice(0, 4);
    const mo = raw.slice(4, 6);
    const d  = raw.slice(6, 8);
    const h  = raw.slice(8, 10);
    const mi = raw.slice(10, 12);
    const s  = raw.slice(12, 14);
    return `${h}:${mi}:${s} ngày ${d}/${mo}/${y}`;
}

/**
 * Decode vnp_OrderInfo (may be URL-encoded)
 */
function decodeOrderInfo(raw) {
    try { return decodeURIComponent(raw.replace(/\+/g, ' ')); }
    catch { return raw; }
}

/* ── Render Result Card ──────────────────────────────────── */

function renderResult(params) {
    const card       = document.getElementById('result-card');
    const icon       = document.getElementById('result-icon');
    const heading    = document.getElementById('result-heading');
    const desc       = document.getElementById('result-desc');
    const details    = document.getElementById('txn-details');
    const table      = document.getElementById('txn-table');

    const responseCode = params.get('vnp_ResponseCode');
    const hasError     = params.get('error') === 'invalid_signature';
    const isSuccess    = responseCode === '00';

    if (hasError || responseCode === '97') {
        // ── Invalid signature / Tampered ──────────────────
        card.classList.add('is-error');
        icon.classList.add('icon-error');
        icon.textContent   = '🚨';
        heading.textContent = 'Xác thực thất bại';
        desc.textContent    = 'Chữ ký giao dịch không khớp. Dữ liệu có thể đã bị can thiệp.';

    } else if (isSuccess) {
        // ── Success ───────────────────────────────────────
        card.classList.add('is-success');
        icon.classList.add('icon-success');
        icon.textContent    = '✅';
        heading.textContent = 'Thanh toán thành công!';
        desc.textContent    = RESPONSE_CODES['00'];
        details.style.display = 'block';
        renderTable(table, params);

    } else if (responseCode) {
        // ── Failed with known code ────────────────────────
        card.classList.add('is-error');
        icon.classList.add('icon-error');
        icon.textContent    = '❌';
        heading.textContent = 'Giao dịch thất bại';
        desc.textContent    = RESPONSE_CODES[responseCode] || `Mã lỗi: ${responseCode}`;
        details.style.display = 'block';
        renderTable(table, params);

    } else {
        // ── Unknown / No params ───────────────────────────
        card.classList.add('is-error');
        icon.classList.add('icon-error');
        icon.textContent    = '⚠️';
        heading.textContent = 'Không có kết quả';
        desc.textContent    = 'Không tìm thấy dữ liệu giao dịch. Vui lòng thử lại từ trang chủ.';
    }

    // Animate card in
    requestAnimationFrame(() => {
        requestAnimationFrame(() => card.classList.add('show'));
    });
}

/**
 * Render transaction detail rows inside txn-table
 */
function renderTable(container, params) {
    const rows = [];

    for (const [key, label] of Object.entries(FIELD_LABELS)) {
        const raw = params.get(key);
        if (!raw) continue;

        let displayValue = raw;
        let valueClass   = 'txn-val';

        if (key === 'vnp_Amount') {
            displayValue = formatAmount(raw);
            valueClass  += ' is-amount';
        } else if (key === 'vnp_PayDate') {
            displayValue = formatPayDate(raw);
        } else if (key === 'vnp_ResponseCode') {
            displayValue = `${raw} – ${RESPONSE_CODES[raw] || 'Không xác định'}`;
        } else if (key === 'vnp_OrderInfo') {
            displayValue = decodeOrderInfo(raw);
        } else if (key === 'vnp_TransactionStatus') {
            displayValue = raw === '00' ? '00 – Hoàn thành' : `${raw} – Không thành công`;
        }

        rows.push(`
            <div class="txn-row" role="row">
                <span class="txn-key" role="rowheader">${label}</span>
                <span class="${valueClass}" role="cell">${displayValue}</span>
            </div>
        `);
    }

    container.innerHTML = rows.length
        ? rows.join('')
        : '<div class="txn-row"><span class="txn-val" style="color:var(--text-muted)">Không có dữ liệu chi tiết</span></div>';
}

/* ── Init ────────────────────────────────────────────────── */

document.addEventListener('DOMContentLoaded', () => {
    const params = new URLSearchParams(window.location.search);
    renderResult(params);
});
