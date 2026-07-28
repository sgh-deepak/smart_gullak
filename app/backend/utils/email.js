const { Resend } = require('resend');

// The Resend constructor THROWS when the API key is missing. Building the
// client at module load meant a fresh clone - where .env.example leaves
// RESEND_API_KEY blank - crashed the entire server on startup rather than
// just disabling password-reset email. Constructing it lazily keeps email
// optional locally: everything else runs, and only a reset attempt fails.
let resendClient = null;
function getResend() {
  if (!process.env.RESEND_API_KEY) {
    throw new Error('RESEND_API_KEY is not set - password reset email cannot be sent');
  }
  if (!resendClient) resendClient = new Resend(process.env.RESEND_API_KEY);
  return resendClient;
}

// Resend's shared "onboarding@resend.dev" sender works without verifying your
// own domain first - fine for a project like this. Once you verify a real
// domain with Resend, swap this for an address on that domain instead.
const FROM_ADDRESS = process.env.RESEND_FROM || 'SmartGullak <onboarding@resend.dev>';

async function sendPasswordResetEmail(toEmail, resetUrl) {
  // The Resend SDK does NOT throw on a failed send - it resolves with
  // { data, error }. Without this check, a failed send would look identical
  // to a successful one and the caller would never know.
  const { error } = await getResend().emails.send({
    from: FROM_ADDRESS,
    to: toEmail,
    subject: 'Reset your SmartGullak password',
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto;">
        <h2>Reset your password</h2>
        <p>We got a request to reset your SmartGullak password. Click the button below to choose a new one - this link expires in 15 minutes.</p>
        <p style="margin: 24px 0;">
          <a href="${resetUrl}" style="background:#4F46E5;color:white;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600;">
            Reset Password
          </a>
        </p>
        <p style="color:#6b7280;font-size:13px;">If you didn't request this, you can safely ignore this email - your password won't change.</p>
      </div>
    `,
  });

  if (error) {
    throw new Error(`Resend failed to send email: ${error.message}`);
  }
}

module.exports = { sendPasswordResetEmail };
