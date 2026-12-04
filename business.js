import { randomUUID } from 'crypto'
import * as persistence from './persistence.js'


const STATUS_LIST = ['Received', 'Washing', 'Ready', 'Delivered']

// Sessions last this long after the most recent request (sliding window)
const SESSION_MINUTES = 10

/**
 * Get all services
 * @returns A list of Objects
 */
export async function getServices() {
    return await persistence.getServices()
}

export async function getService(serviceId) {
    return await persistence.getService(serviceId)
}

/**
 * Get the list of every possible order status, in the order they must occur.
 * @returns A list of strings
 */
export function getStatusList() {
    return [...STATUS_LIST]
}

/**
 * Build a lookup of service ID to price so that order totals can be calculated
 * without asking the database about each item individually.
 * @returns An object whose keys are service IDs and values are prices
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
 * Add up the price of the items in an order (no minimum charge or delivery).
 * @param {*} items The items of an order
 * @param {*} prices Lookup of service ID to price
 * @returns The total as a Number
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
 * @returns The customer object with an orders list, or null if the customer does not exist.
 */
export async function getCustomerInformation(cid) {
    let customer = await persistence.getCustomerInformation(cid)
    return await attachOrders(customer)
}

/**
 * Get a customer along with a summary of their orders, searching by phone number.
 * @param {string} phone The customer phone number
 * @returns The customer object with an orders list, or null if the customer does not exist.
 */
export async function getCustomerByPhone(phone) {
    let customer = await persistence.getCustomerByPhone(phone)
    return await attachOrders(customer)
}

/**
 * Add the order summary list to a customer.
 * @param {*} customer The customer object, or null
 * @returns The same customer with an orders list, or null if no customer was given
 */
async function attachOrders(customer) {
    if (!customer) {
        return null
    }
    let cid = customer._id
    let orders = await persistence.getCustomerOrders(cid)
    let prices = await getPriceLookup()
    customer.orders = orders.map(ord => ({
        order: ord._id,
        date: ord.orderDate,
        status: ord.status,
        total: sumItems(ord.items, prices)
    }))
    return customer
}

/**
 * Get every order in the system along with the name of the customer who placed it.
 * @returns A list of objects with orderId, customer, date and status
 */
export async function getAllOrders() {
    let orders = await persistence.getOrders()
    let names = {}
    let result = []
    for (let ord of orders) {
        let key = String(ord.customerId)
        if (!(key in names)) {
            let customer = await persistence.getCustomerInformation(ord.customerId)
            names[key] = customer ? customer.name : 'Unknown customer'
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

export async function getOrderDetails(oid) {
    return await persistence.getOrderDetails(oid)
}


/**
 * Attempt to update the order status to a new status level following the ordering rules. 
 * The newly updated state will be stored if the state change is allowed.
 * 
 * @param {string} oid The ID of the order to change
 * @param {string} newStatus The new state that we would like to switch to.
 * @returns true if the operation is successful, false otherwise
 */
export async function updateOrderStatus(oid, newStatus) {
    let order = await persistence.getOrderDetails(oid)
    if (!order) {
        return false
    }
    let currentPos = STATUS_LIST.indexOf(order.status)
    let newPos = STATUS_LIST.indexOf(newStatus)
    if (newPos === -1 || newPos <= currentPos) {
        return false
    }
    return await persistence.updateOrderStatus(oid, newStatus)
}

/**
 * Interact with the customer to create a new order then save it to the storage.
 * @returns 
 */
export async function createNewOrder(customerId, orderItems) {
    let customer = await persistence.getCustomerInformation(customerId)
    if (!customer) {
        return null
    }

    let prices = await getPriceLookup()
    let pricedItems = orderItems.map(it => ({ price: prices[String(it.serviceId)] || 0, quantity: it.quantity }))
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

function computeSubTotals(items) {
    const minimum_charge = Number(process.env.MINIMUM_ORDER_CHARGE) || 0
    const free_delivery_threshold = Number(process.env.FREE_DELIVERY_THRESHOLD) || 0
    const delivery_fee = Number(process.env.DELIVERY_CHARGE) || 0
    let subTotal = 0
    for (let it of items) {
        subTotal += it.quantity*it.price
    }
    let minOrderAdjustment = 0
    if (minimum_charge) {
        minOrderAdjustment = Math.max(0, minimum_charge - subTotal)
    }
    let deliveryCharge = delivery_fee
    if (subTotal > free_delivery_threshold) {
        deliveryCharge = 0
    }
    let total = subTotal + minOrderAdjustment + deliveryCharge

    return {
        subTotal,
        minOrderAdjustment,
        deliveryCharge,
        total
    }
}

export async function generateInvoice(orderId) {
    let orderDetails = await persistence.getOrderDetails(orderId)
    if (!orderDetails) {
        return null
    }
    let customerDetails = await persistence.getCustomerInformation(orderDetails.customerId)
    let serviceItems = []
    for (let it of orderDetails.items) {
        let service = await getService(it.serviceId)
        serviceItems.push({
            service: service.name,
            quantity: it.quantity,
            price: service.price,
            lineTotal: it.quantity*service.price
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
 * Check an email/password pair against the customers and then the staff users.  If it is
 * valid a new session is started and stored in the database.
 * @param {string} email The email address
 * @param {string} password The plain text password
 * @returns An object with sessionId, userType ('customer' or 'staff') and expiry, or null if
 *          the email/password are not valid
 */
export async function login(email, password) {
    let userType = 'customer'
    let user = await persistence.findCustomerByCredentials(email, password)
    if (!user) {
        userType = 'staff'
        user = await persistence.findStaffByCredentials(email, password)
    }
    if (!user) {
        return null
    }
    let session = {
        sessionId: randomUUID(),
        userId: user._id,
        userType: userType,
        email: user.email,
        expiry: new Date(Date.now() + SESSION_MINUTES * 60 * 1000)
    }
    await persistence.createSession(session)
    return session
}

/**
 * Look up a session and make sure it has not expired.  Expired sessions are deleted.  A valid
 * session is extended so that it expires SESSION_MINUTES after this request (sliding window).
 * @param {string} sessionId The id from the session cookie
 * @returns The session object, or null if there is no valid session
 */
export async function getSession(sessionId) {
    if (typeof sessionId !== 'string' || sessionId === '') {
        return null
    }
    let session = await persistence.getSession(sessionId)
    if (!session) {
        return null
    }
    if (session.expiry <= new Date()) {
        await persistence.deleteSession(sessionId)
        return null
    }
    session.expiry = new Date(Date.now() + SESSION_MINUTES * 60 * 1000)
    await persistence.updateSessionExpiry(sessionId, session.expiry)
    return session
}

/**
 * End a session.
 * @param {string} sessionId The id from the session cookie
 */
export async function logout(sessionId) {
    if (typeof sessionId === 'string' && sessionId !== '') {
        await persistence.deleteSession(sessionId)
    }
}

/**
 * Get the length of a session in milliseconds, so the cookie can last as long as the session.
 * @returns The session length in milliseconds
 */
export function getSessionLength() {
    return SESSION_MINUTES * 60 * 1000
}
