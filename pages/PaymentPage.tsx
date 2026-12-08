import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { PayPalScriptProvider, PayPalButtons } from "@paypal/react-paypal-js";
import { useAuth } from '../contexts/AuthContext';

const paypalClientId = import.meta.env.VITE_PAYPAL_CLIENT_ID as string | undefined;
const paypalCurrency = (import.meta.env.VITE_PAYPAL_CURRENCY as string) || 'ZAR';

declare const YocoSDK: any;

const PaymentPage: React.FC = () => {
    const { user, token } = useAuth();
    const [amount, setAmount] = useState<number>(100);
    const [loading, setLoading] = useState(false);
    const navigate = useNavigate();

    const location = useLocation();

    React.useEffect(() => {
        const searchString = window.location.search || location.search;
        const queryParams = new URLSearchParams(searchString);
        const yocoSuccess = queryParams.get('yoco_success');
        const pendingCheckoutId = sessionStorage.getItem('pendingYocoCheckout');

        if (yocoSuccess === 'true' && pendingCheckoutId && token) {
            setLoading(true);
            const verifyPayment = async () => {
                try {
                    const response = await fetch(`${import.meta.env.VITE_API_URL || 'https://queue-marshal-api.onrender.com'}/api/payments/yoco/verify-checkout`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${token}`
                        },
                        body: JSON.stringify({ checkoutId: pendingCheckoutId })
                    });

                    const data = await response.json();
                    if (data.success) {
                        alert(`Successful! Funds added to your wallet.`);
                        sessionStorage.removeItem('pendingYocoCheckout');
                        navigate('/dashboard');
                    } else {
                        if (data.message === 'Payment already processed.') {
                            sessionStorage.removeItem('pendingYocoCheckout');
                            navigate('/dashboard');
                        } else {
                            alert("Payment verification failed: " + (data.error || 'Unknown error.'));
                        }
                    }
                } catch (error) {
                    alert('Error verifying payment.');
                } finally {
                    setLoading(false);
                }
            };
            verifyPayment();
        }
    }, [location.search, token, navigate]);

    const handleYocoPayment = async () => {
        setLoading(true);
        try {
            const baseUrl = window.location.origin + window.location.pathname;
            const successUrl = `${baseUrl}?yoco_success=true#/payment`;
            const cancelUrl = `${baseUrl}#/payment`;

            const response = await fetch(`${import.meta.env.VITE_API_URL || 'https://queue-marshal-api.onrender.com'}/api/payments/yoco/create-checkout`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    amountInCents: amount * 100,
                    successUrl,
                    cancelUrl
                })
            });

            const data = await response.json();
            if (data.success && data.redirectUrl) {
                // Save checkout ID to verify when they return
                sessionStorage.setItem('pendingYocoCheckout', data.checkoutId);
                // Redirect user to Yoco's hosted payment page
                window.location.href = data.redirectUrl;
            } else {
                const errorMsg = data.error || data.message || "Unknown error";
                console.error('Yoco Initiation Failed:', errorMsg, data.details);
                alert("Failed to initiate Yoco payment: " + errorMsg);
                setLoading(false);
            }
        } catch (error) {
            alert("Network error processing payment.");
            setLoading(false);
        }
    };

    if (!user) {
        return (
            <div className="flex-1 bg-dark-900 flex items-center justify-center p-6">
                <div className="max-w-md w-full bg-dark-800 border border-dark-600/50 rounded-3xl p-8 text-center">
                    <h1 className="text-xl font-bold text-white mb-2">Sign in to top up</h1>
                    <p className="text-dark-300 text-sm mb-6">Your wallet and payment history are tied to your account.</p>
                    <button
                        onClick={() => navigate('/login')}
                        className="px-4 py-2 rounded-xl bg-primary-500 text-dark-900 font-semibold"
                    >
                        Go to sign in
                    </button>
                </div>
            </div>
        );
    }

    return (
        <div className="flex-1 bg-dark-900 overflow-y-auto p-6 md:p-12">
                <div className="max-w-2xl mx-auto">
                    <button
                        onClick={() => navigate(-1)}
                        className="mb-8 flex items-center text-dark-300 hover:text-white transition-colors"
                    >
                        <svg className="w-5 h-5 mr-2" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
                        </svg>
                        Back to Dashboard
                    </button>

                    <h1 className="text-3xl font-extrabold text-white mb-2">Recharge Wallet</h1>
                    <p className="text-dark-300 mb-8">Choose an amount and your preferred payment method.</p>

                    <div className="bg-dark-800 rounded-3xl border border-dark-600/50 p-8 shadow-2xl">
                        <div className="mb-8">
                            <label className="block text-sm font-medium text-dark-200 mb-3">Top-up Amount (Rands/USD)</label>
                            <div className="grid grid-cols-4 gap-3 mb-4">
                                {[50, 100, 200, 500].map(val => (
                                    <button
                                        key={val}
                                        onClick={() => setAmount(val)}
                                        className={`py-3 rounded-xl border text-sm font-bold transition-all ${amount === val
                                            ? 'bg-primary text-dark-900 border-primary shadow-lg shadow-primary/20'
                                            : 'bg-dark-700 text-white border-dark-500 hover:bg-dark-600'}`}
                                    >
                                        {val}
                                    </button>
                                ))}
                            </div>
                            <input
                                type="number"
                                value={amount}
                                onChange={(e) => setAmount(Number(e.target.value))}
                                className="w-full px-4 py-4 bg-dark-700 border border-dark-500 rounded-2xl text-white font-bold text-center text-xl focus:border-primary focus:ring-1 focus:ring-primary transition-all outline-none"
                            />
                        </div>

                        <div className="space-y-6">
                            {/* YOCO Button */}
                            <button
                                onClick={handleYocoPayment}
                                disabled={loading}
                                className="w-full py-5 bg-[#005aff] text-white font-black text-lg rounded-2xl hover:brightness-110 transition-all flex items-center justify-center space-x-3 shadow-xl shadow-blue-500/10 disabled:opacity-50"
                            >
                                <span className="uppercase tracking-tighter italic">YOCO</span>
                                <span>Pay with Card (SA)</span>
                            </button>

                            {paypalClientId && (
                                <>
                                    <div className="relative py-2">
                                        <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-dark-600"></div></div>
                                        <div className="relative flex justify-center text-xs uppercase"><span className="bg-dark-800 px-4 text-dark-400">Or pay with PayPal</span></div>
                                    </div>

                                    <PayPalScriptProvider options={{ clientId: paypalClientId, currency: paypalCurrency, intent: 'capture' }}>
                                        <PayPalButtons
                                            style={{ layout: 'vertical', shape: 'pill', label: 'pay' }}
                                            forceReRender={[amount, paypalCurrency]}
                                            createOrder={async () => {
                                                const res = await fetch(`${import.meta.env.VITE_API_URL || 'https://queue-marshal-api.onrender.com'}/api/payments/paypal/create-order`, {
                                                    method: 'POST',
                                                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                                                    body: JSON.stringify({ amount, currency: paypalCurrency }),
                                                });
                                                const data = await res.json();
                                                if (!data.id) throw new Error(data.error || 'Could not start PayPal checkout.');
                                                return data.id;
                                            }}
                                            onApprove={async (data) => {
                                                setLoading(true);
                                                try {
                                                    const res = await fetch(`${import.meta.env.VITE_API_URL || 'https://queue-marshal-api.onrender.com'}/api/payments/paypal/capture-order`, {
                                                        method: 'POST',
                                                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                                                        body: JSON.stringify({ orderId: data.orderID }),
                                                    });
                                                    const result = await res.json();
                                                    if (result.success) {
                                                        alert(`PayPal payment successful. R${result.balanceUpdate?.toFixed(2)} added to your wallet.`);
                                                        navigate('/dashboard');
                                                    } else {
                                                        alert(result.error || 'PayPal payment could not be captured.');
                                                    }
                                                } catch {
                                                    alert('Error confirming the PayPal payment. Please contact support with your PayPal receipt.');
                                                } finally {
                                                    setLoading(false);
                                                }
                                            }}
                                            onError={(err) => {
                                                console.error('PayPal error', err);
                                            }}
                                        />
                                    </PayPalScriptProvider>
                                </>
                            )}

                        </div>
                    </div>

                    <div className="mt-8 text-center">
                        <p className="text-xs text-dark-400">
                            Payments are processed securely. Your card details are never stored on our servers.
                        </p>
                    </div>
                </div>
            </div>
    );
};

export default PaymentPage;
