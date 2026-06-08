// ============================================================
// main.js – Logic trang chủ (index.html)
// TechStore VNPAY Integration – Nhóm 2 TMDT
// ============================================================

'use strict';

/* ── Helpers ─────────────────────────────────────────────── */

/**
 * Format số thành dạng tiền Việt: 36990000 → "36,990,000"
 */
function formatVND(num) {
    return new Intl.NumberFormat('vi-VN').format(Math.round(num));
}

/**
 * Đặt nhanh số tiền từ nút preset
 * @param {number} amount
 */
function setAmount(amount) {
    const input = document.getElementById('payment-amount');
    if (input) {
        input.value = amount;
        input.dispatchEvent(new Event('input'));
    }
}

/* ── UI State ────────────────────────────────────────────── */

function setLoading(isLoading) {
    const btn    = document.getElementById('btn-pay');
    const label  = document.getElementById('btn-label');
    const loader = document.getElementById('btn-loading');

    btn.disabled = isLoading;

    if (isLoading) {
        label.style.display  = 'none';
        loader.style.display = 'flex';
    } else {
        label.style.display  = 'flex';
        loader.style.display = 'none';
    }
}

function showError(message) {
    const banner = document.getElementById('error-banner');
    const text   = document.getElementById('error-text');
    text.textContent    = message;
    banner.style.display = 'flex';
    // Auto-hide after 6 seconds
    setTimeout(hideError, 6000);
}

function hideError() {
    document.getElementById('error-banner').style.display = 'none';
}

/* ── Main Payment Flow ───────────────────────────────────── */

/**
 * startPayment()
 * Validate → POST /create-payment → redirect to VNPAY URL
 */
async function startPayment() {
    hideError();

    const input  = document.getElementById('payment-amount');
    const amount = parseInt(input.value, 10);

    // ── Client-side validation ────────────────────────────
    if (!amount || isNaN(amount)) {
        showError('Vui lòng nhập số tiền thanh toán.');
        input.focus();
        return;
    }
    if (amount < 5_000) {
        showError('Số tiền tối thiểu là 5,000đ.');
        input.focus();
        return;
    }
    if (amount > 100_000_000) {
        showError('Số tiền tối đa là 100,000,000đ.');
        input.focus();
        return;
    }

    setLoading(true);

    try {
        // ── Gọi API tạo Payment URL ───────────────────────
        const response = await fetch('/create-payment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                amount:    amount,
                orderInfo: `Thanh toan MacBook Pro 14 M3 - ${new Date().toLocaleDateString('vi-VN')}`,
            }),
        });

        if (!response.ok) {
            const err = await response.json().catch(() => ({}));
            throw new Error(err.error || `HTTP ${response.status}`);
        }

        const { url } = await response.json();

        if (!url) throw new Error('Server không trả về URL thanh toán.');

        // ── Redirect sang VNPAY ───────────────────────────
        window.location.href = url;

    } catch (err) {
        console.error('[Payment] Error:', err);
        showError(err.message || 'Không thể kết nối tới server. Vui lòng thử lại.');
        setLoading(false);
    }
}

/* ── Init ────────────────────────────────────────────────── */

document.addEventListener('DOMContentLoaded', () => {
    // Cho phép nhấn Enter trong ô số tiền để thanh toán
    const input = document.getElementById('payment-amount');
    if (input) {
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') startPayment();
        });

        // Xóa lỗi khi người dùng sửa input
        input.addEventListener('input', hideError);
    }
});
