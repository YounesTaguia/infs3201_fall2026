import nodemailer from 'nodemailer'

/**
 * Sends a laundry invoice to a customer.
 * @param {string} email
 * @param {string} orderId
 * @param {string} filePath
 */
export async function sendInvoice(email, orderId, filePath) {
    let transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT),
        secure: process.env.SMTP_SECURE === 'true',
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS
        }
    })

    let info = await transporter.sendMail({
        from: process.env.SMTP_USER,
        to: email,
        subject: 'Laundry Order Ready - ' + orderId,
        text: 'Your laundry is ready. Please find your invoice attached.',
        attachments: [
            {
                filename: 'invoice.pdf',
                path: filePath
            }
        ]
    })

    console.log('Email sent successfully')
    console.log(nodemailer.getTestMessageUrl(info))

    return info
}