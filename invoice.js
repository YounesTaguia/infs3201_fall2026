import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { writeFile } from 'fs/promises'
import * as business from './business.js'

/**
 * Generates a styled PDF invoice.
 * @param {string} orderId
 * @param {string} filePath
 * @returns {Promise<string>}
 */
export async function createInvoice(orderId, filePath) {
    let invoice = await business.generateInvoice(orderId)

    if (!invoice) {
        throw new Error('Order not found')
    }

    let pdf = await PDFDocument.create()
    let page = pdf.addPage([595, 842])

    let font = await pdf.embedFont(StandardFonts.Helvetica)
    let bold = await pdf.embedFont(StandardFonts.HelveticaBold)

    let blue = rgb(0.10, 0.22, 0.38)
    let white = rgb(1, 1, 1)
    let gray = rgb(0.93, 0.95, 0.97)
    let black = rgb(0, 0, 0)

    function text(value, x, y, size = 12, style = font, color = black) {
        page.drawText(String(value), {
            x, y, size, font: style, color
        })
    }

    page.drawRectangle({
        x: 0, y: 730, width: 595,
        height: 112, color: blue
    })

    text('LAUNDRY SERVICES', 40, 790, 24, bold, white)
    text('CUSTOMER INVOICE', 40, 755, 14, font, white)

    text('BILL TO', 40, 690, 12, bold, blue)
    text(invoice.customer, 40, 665, 14, bold)
    text('Order: ' + invoice.order, 40, 640)
    text('Date: ' + invoice.date, 40, 620)
    text('Status: ' + invoice.status, 40, 600)

    let y = 550

    function tableHeader() {
        page.drawRectangle({
            x: 40, y: y, width: 515,
            height: 30, color: blue
        })

        text('Service', 50, y + 10, 12, bold, white)
        text('Qty', 310, y + 10, 12, bold, white)
        text('Price', 375, y + 10, 12, bold, white)
        text('Total', 475, y + 10, 12, bold, white)

        y -= 35
    }

    tableHeader()

    for (let item of invoice.serviceItems) {
        if (y < 100) {
            page = pdf.addPage([595, 842])
            y = 760
            tableHeader()
        }

        page.drawRectangle({
            x: 40, y: y, width: 515,
            height: 30, color: gray
        })

        text(item.service, 50, y + 10)
        text(item.quantity, 310, y + 10)
        text(item.price + ' QAR', 375, y + 10)
        text(item.lineTotal + ' QAR', 475, y + 10)

        y -= 35
    }

    if (y < 230) {
        page = pdf.addPage([595, 842])
        y = 760
    }

    y -= 25

    text('Subtotal:', 300, y)
    text(invoice.subTotal + ' QAR', 460, y)

    y -= 25

    text('Minimum adjustment:', 300, y)
    text(invoice.minimumAdjustment + ' QAR', 460, y)

    y -= 25

    text('Delivery:', 300, y)
    text(invoice.delivery + ' QAR', 460, y)

    y -= 55

    page.drawRectangle({
        x: 290, y: y - 10, width: 265,
        height: 40, color: blue
    })

    text('TOTAL DUE', 305, y + 5, 14, bold, white)
    text(invoice.total + ' QAR', 455, y + 5, 14, bold, white)

    text('Thank you for choosing our laundry services!',
        40, 65, 11, font, blue)

    let bytes = await pdf.save()
    await writeFile(filePath, bytes)

    return filePath
}