
import { randomUUID } from 'crypto'
import { mkdir, unlink } from 'fs/promises'
import path from 'path'
import * as persistence from './persistence.js'

const STATUS_LIST = ['Received', 'Washing', 'Ready', 'Delivered']

// Sessions last this long after the most recent request (sliding window)
const SESSION_MINUTES = 10

/**
 * Get all services.
 * @returns {Promise<Array>} A list of service objects
 */
export async function getServices() {
    return await persistence.getServices()
}

/**
 * Get information about a single service.
 * @param {string} serviceId The service ID
 * @returns {Promise<Object|null>} The service object or null
 */
export async function getService(serviceId) {
    return await persistence.getService(serviceId)
}

/**
 * Get the list of every possible order status,
 * in the order they must occur.
 * @returns {Array<string>} A list of status names
 */
export function getStatusList() {
    return [...STATUS_LIST]
}

/**
 * Build a lookup of service ID to price so that order totals
 * can be calculated without asking the database about each item.
 * @returns {Promise<Object>} An object containing service IDs and prices
 */
async function getPriceLookup() {
    let services = await persistence.getServices()
    let prices = {}

    for (let s of services) {
        prices[String(s._id)] = s.price
    }

    return prices
}

/**
 * Add up the price of the items in an order
 * without minimum charges or delivery.
 * @param {Array} items The items of an order
 * @param {Object} prices Lookup of service ID to price
 * @returns {number} The total price
 */
function sumItems(items, prices) {
    let total = 0

    for (let item of items) {
        let price = prices[String(item.serviceId)]

        if (price !== undefined) {
            total += price * item.quantity
        }
    }

    return total
}

/**
 * Get a customer along with a summary of their orders.
 * @param {string} cid The customer ID
 * @returns {Promise<Object|null>} Customer information and orders
 */
export async function getCustomerInformation(cid) {
    let customer = await persistence.getCustomerInformation(cid)
    return await attachOrders(customer)
}

/**
 * Get a customer and their orders by searching for their phone number.
 * @param {string} phone The customer phone number
 * @returns {Promise<Object|null>} Customer information and orders
 */
export async function getCustomerByPhone(phone) {
    let customer = await persistence.getCustomerByPhone(phone)
    return await attachOrders(customer)
}

/**
 * Add the order summary list to a customer.
 * @param {Object|null} customer The customer object or null
 * @returns {Promise<Object|null>} The customer with their orders
 */
async function attachOrders(customer) {
    if (!customer) {
        return null
    }

    let cid = customer._id
    let orders = await persistence.getCustomerOrders(cid)
    let prices = await getPriceLookup()

    customer.orders = []

    // Build the order summary for each customer
    for (let ord of orders) {
        customer.orders.push({
            order: ord._id,
            date: ord.orderDate,
            status: ord.status,
            total: sumItems(ord.items, prices)
        })
    }

    return customer
}

/**
 * Get every order along with the name of the customer who placed it.
 * @returns {Promise<Array>} A list of order summaries
 */
export async function getAllOrders() {
    let orders = await persistence.getOrders()
    let names = {}
    let result = []

    for (let ord of orders) {
        let key = String(ord.customerId)

        // Cache customer names to avoid repeated database queries
        if (!(key in names)) {
            let customer = await persistence.getCustomerInformation(
                ord.customerId
            )

            names[key] = customer
                ? customer.name
                : 'Unknown customer'
        }

        result.push({
            orderId: ord._id,
            customer: names[key],
            date: ord.orderDate,
            status: ord.status
        })
    }

    return result
}

/**
 * Get details about a single order.
 * @param {string} oid The order ID
 * @returns {Promise<Object|null>} The order details or null
 */
export async function getOrderDetails(oid) {
    return await persistence.getOrderDetails(oid)
}

/**
 * Attempt to update an order status following the ordering rules.
 * The new status is stored only if the change is allowed.
 * @param {string} oid The ID of the order to change
 * @param {string} newStatus The new order status
 * @returns {Promise<boolean>} True if the operation is successful
 */
export async function updateOrderStatus(oid, newStatus) {
    let order = await persistence.getOrderDetails(oid)

    if (!order) {
        return false
    }

    let currentPos = STATUS_LIST.indexOf(order.status)
    let newPos = STATUS_LIST.indexOf(newStatus)

    // Prevent invalid or backward status changes
    if (newPos === -1 || newPos <= currentPos) {
        return false
    }

    return await persistence.updateOrderStatus(oid, newStatus)
}

/**
 * Create a new customer order and save it to the database.
 * @param {string} customerId The customer ID
 * @param {Array} orderItems The services and quantities ordered
 * @returns {Promise<Object|null>} The created order or null
 */
export async function createNewOrder(customerId, orderItems) {
    let customer = await persistence.getCustomerInformation(
        customerId
    )

    if (!customer) {
        return null
    }

    let prices = await getPriceLookup()
    let pricedItems = []

    // Retrieve the price for each item
    for (let it of orderItems) {
        pricedItems.push({
            price: prices[String(it.serviceId)] || 0,
            quantity: it.quantity
        })
    }

    let totals = computeSubTotals(pricedItems)
    let today = new Date()
    let orderDate = today.toISOString().substring(0, 10)

    let order = {
        customerId: customerId,
        orderDate: orderDate,
        status: 'Received',
        items: orderItems,
        total: totals.total
    }

    return await persistence.createOrder(order)
}

/**
 * Calculate the subtotal, minimum order adjustment,
 * delivery charge and final total.
 * @param {Array} items The items containing prices and quantities
 * @returns {Object} The calculated order totals
 */
function computeSubTotals(items) {
    const minimum_charge =
        Number(process.env.MINIMUM_ORDER_CHARGE) || 0

    const free_delivery_threshold =
        Number(process.env.FREE_DELIVERY_THRESHOLD) || 0

    const delivery_fee =
        Number(process.env.DELIVERY_CHARGE) || 0

    let subTotal = 0

    for (let it of items) {
        subTotal += it.quantity * it.price
    }

    // Apply the minimum order charge if required
    let minOrderAdjustment = 0

    if (minimum_charge) {
        minOrderAdjustment = Math.max(
            0,
            minimum_charge - subTotal
        )
    }

    // Remove the delivery charge for qualifying orders
    let deliveryCharge = delivery_fee

    if (subTotal > free_delivery_threshold) {
        deliveryCharge = 0
    }

    let total =
        subTotal + minOrderAdjustment + deliveryCharge

    return {
        subTotal,
        minOrderAdjustment,
        deliveryCharge,
        total
    }
}

/**
 * Retrieve order and customer information for a PDF invoice.
 * Calculates the invoice totals using the existing business rules.
 * @param {string} orderId The order ID
 * @returns {Promise<Object|null>} The invoice information
 */
export async function generateInvoice(orderId) {
    let orderDetails = await persistence.getOrderDetails(orderId)

    if (!orderDetails) {
        return null
    }

    let customerDetails =
        await persistence.getCustomerInformation(
            orderDetails.customerId
        )

    let serviceItems = []

    // Retrieve the service information for each ordered item
    for (let it of orderDetails.items) {
        let service = await getService(it.serviceId)

        serviceItems.push({
            service: service.name,
            quantity: it.quantity,
            price: service.price,
            lineTotal: it.quantity * service.price
        })
    }

    let totals = computeSubTotals(serviceItems)

    return {
        order: orderDetails._id,
        date: orderDetails.orderDate,
        status: orderDetails.status,
        customer: customerDetails.name,
        serviceItems: serviceItems,
        subTotal: totals.subTotal,
        minimumAdjustment: totals.minOrderAdjustment,
        delivery: totals.deliveryCharge,
        total: totals.total
    }
}

/**
 * Check an email/password pair against the customers
 * and then the staff users.
 * If valid, a new session is created and stored in the database.
 * @param {string} email The email address
 * @param {string} password The plain text password
 * @returns {Promise<Object|null>} The session or null
 */
export async function login(email, password) {
    let userType = 'customer'

    let user = await persistence.findCustomerByCredentials(
        email,
        password
    )

    if (!user) {
        userType = 'staff'

        user = await persistence.findStaffByCredentials(
            email,
            password
        )
    }

    if (!user) {
        return null
    }

    // Create a unique session for the authenticated user
    let session = {
        sessionId: randomUUID(),
        userId: user._id,
        userType: userType,
        email: user.email,
        expiry: new Date(
            Date.now() + SESSION_MINUTES * 60 * 1000
        )
    }

    await persistence.createSession(session)

    return session
}

/**
 * Look up a session and make sure it has not expired.
 * Expired sessions are deleted. Valid sessions are extended
 * after each request using a sliding window.
 * @param {string} sessionId The ID from the session cookie
 * @returns {Promise<Object|null>} A valid session or null
 */
export async function getSession(sessionId) {
    if (typeof sessionId !== 'string' || sessionId === '') {
        return null
    }

    let session = await persistence.getSession(sessionId)

    if (!session) {
        return null
    }

    // Delete expired sessions
    if (session.expiry <= new Date()) {
        await persistence.deleteSession(sessionId)
        return null
    }

    // Extend the expiry time of a valid session
    session.expiry = new Date(
        Date.now() + SESSION_MINUTES * 60 * 1000
    )

    await persistence.updateSessionExpiry(
        sessionId,
        session.expiry
    )

    return session
}

/**
 * End a session when the user logs out.
 * @param {string} sessionId The ID from the session cookie
 * @returns {Promise<void>}
 */
export async function logout(sessionId) {
    if (typeof sessionId === 'string' && sessionId !== '') {
        await persistence.deleteSession(sessionId)
    }
}

/**
 * Get the length of a session in milliseconds so the cookie
 * can last as long as the session.
 * @returns {number} The session length in milliseconds
 */
export function getSessionLength() {
    return SESSION_MINUTES * 60 * 1000
}

/**
 * Save or replace a customer's pickup location image.
 * The image is stored in the server's filesystem and its
 * filename is stored in MongoDB.
 * @param {string} customerId The authenticated customer's ID
 * @param {Object} photo The uploaded JPG image
 * @returns {Promise<string>} The generated image filename
 */
export async function savePickupPhoto(customerId, photo) {
    let customer = await persistence.getCustomerInformation(
        customerId
    )

    if (!customer) {
        throw new Error('Customer not found')
    }

    // Create the photos directory if it does not exist
    await mkdir('photos', { recursive: true })

    // Generate a unique filename to prevent filename collisions
    let filename = randomUUID() + '.jpg'
    let filePath = path.join('photos', filename)

    // Save the uploaded image to the filesystem
    await photo.mv(filePath)

    let previous

    try {
        // Store the new filename in the customer record
        previous = await persistence.updatePickupPhoto(
            customerId,
            filename
        )

        if (!previous) {
            throw new Error('Customer not found')
        }

    } catch (error) {
        // Remove the new image if the database update fails
        await unlink(filePath).catch(() => {})
        throw error
    }

    // Remove the customer's previous image when replacing it
    if (previous.pickupPhoto &&
        /^[a-f0-9-]{36}\.jpg$/.test(previous.pickupPhoto)) {

        let oldPath = path.join(
            'photos',
            previous.pickupPhoto
        )

        try {
            await unlink(oldPath)

        } catch (error) {
            // Ignore missing files but report other errors
            if (error.code !== 'ENOENT') {
                console.error(
                    'Photo removal failed:',
                    error.message
                )
            }
        }
    }

    return filename
}
