import { PDFDocument, StandardFonts } from 'pdf-lib'
import { writeFile } from 'fs/promises'
import * as business from './business.js'

/**
 * Generate a PDF invoice for an order.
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
    let y = 790

    function line(text) {
        page.drawText(String(text), {
            x: 40,
            y: y,
            size: 12,
            font: font
        })
        y -= 25
    }

    line('Laundry Invoice')
    line('Order: ' + invoice.order)
    line('Customer: ' + invoice.customer)
    line('Date: ' + invoice.date)
    line('Status: ' + invoice.status)

    y -= 20

    for (let item of invoice.serviceItems) {
        line('Service: ' + item.service)
        line('Quantity: ' + item.quantity)
        line('Price: ' + item.price + ' QAR')
        line('Item total: ' + item.lineTotal + ' QAR')
        y -= 10
    }

    line('Subtotal: ' + invoice.subTotal + ' QAR')
    line('Minimum adjustment: ' + invoice.minimumAdjustment + ' QAR')
    line('Delivery: ' + invoice.delivery + ' QAR')
    line('Total: ' + invoice.total + ' QAR')

    let bytes = await pdf.save()
    await writeFile(filePath, bytes)

    return filePath
}