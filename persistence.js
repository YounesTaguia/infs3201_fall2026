
import { MongoClient, ObjectId } from 'mongodb'

const DATABASE_NAME = 'infs3201_fall2026'

// Cached client so that the whole application shares one connection.
// The driver connects automatically the first time an operation is performed.
let client = null

/**
 * Get a handle to the application database, creating the cached client on first use.
 * The connection string is read when needed so that dotenv has already been loaded.
 * @returns {Object} The MongoDB Db object
 */
function getDb() {
    if (!client) {
        client = new MongoClient(process.env.CONNECTION_STRING)
    }
    return client.db(DATABASE_NAME)
}

/**
 * Convert the text form of an identifier from a URL or form into a MongoDB ObjectId.
 * Only a 24 character hexadecimal string is accepted.
 * @param {*} id The identifier as received from the user
 * @returns {ObjectId|null} An ObjectId or null if the identifier is invalid
 */
function toObjectId(id) {
    if (id instanceof ObjectId) {
        return id
    }
    if (typeof id !== 'string' || !/^[0-9a-fA-F]{24}$/.test(id)) {
        return null
    }
    return new ObjectId(id)
}

/**
 * Get all services.
 * @returns {Promise<Array>} A list of service objects
 */
export async function getServices() {
    let db = getDb()
    return await db.collection('services').find({}).toArray()
}

/**
 * Get details about a single service.
 * @param {string} sid Service ID (the _id of the service)
 * @returns {Promise<Object|null>} The service or null if it does not exist
 */
export async function getService(sid) {
    let id = toObjectId(sid)

    if (!id) {
        return null
    }

    let db = getDb()
    return await db.collection('services').findOne({ _id: id })
}

/**
 * Get information about a single customer.
 * @param {string} cid The customer ID (the _id of the customer)
 * @returns {Promise<Object|null>} The customer or null if they do not exist
 */
export async function getCustomerInformation(cid) {
    let id = toObjectId(cid)

    if (!id) {
        return null
    }

    let db = getDb()
    return await db.collection('customers').findOne({ _id: id })
}

/**
 * Get information about a single customer using their phone number.
 * @param {string} phone The customer phone number
 * @returns {Promise<Object|null>} The customer or null if they do not exist
 */
export async function getCustomerByPhone(phone) {
    let db = getDb()
    return await db.collection('customers').findOne({ phone: phone })
}

/**
 * Get all of the orders in the system.
 * @returns {Promise<Array>} A list of order objects
 */
export async function getOrders() {
    let db = getDb()
    return await db.collection('orders').find({}).sort({ _id: 1 }).toArray()
}

/**
 * Get the raw orders for a given customer.
 * @param {string} cid The customer ID (the _id of the customer)
 * @returns {Promise<Array>} A list of orders or an empty list
 */
export async function getCustomerOrders(cid) {
    let id = toObjectId(cid)

    if (!id) {
        return []
    }

    let db = getDb()

    return await db.collection('orders')
        .find({ customerId: id })
        .sort({ _id: 1 })
        .toArray()
}

/**
 * Get details about a single order given the order ID.
 * @param {string} oid The order ID (the _id of the order)
 * @returns {Promise<Object|null>} The order or null if it was not found
 */
export async function getOrderDetails(oid) {
    let id = toObjectId(oid)

    if (!id) {
        return null
    }

    let db = getDb()
    return await db.collection('orders').findOne({ _id: id })
}

/**
 * Change the status of a single order.
 * @param {string} orderId The order to change (its _id)
 * @param {string} newStatus The new status value
 * @returns {Promise<boolean>} True if an order was found, false otherwise
 */
export async function updateOrderStatus(orderId, newStatus) {
    let id = toObjectId(orderId)

    if (!id) {
        return false
    }

    let db = getDb()

    let result = await db.collection('orders').updateOne(
        { _id: id },
        { $set: { status: newStatus } }
    )

    return result.matchedCount > 0
}

/**
 * Insert a single new order document. MongoDB assigns the _id.
 * Customer and service references are stored as ObjectIds so they
 * match the identifiers of the documents they point to.
 * @param {Object} details The order to be stored without an _id
 * @returns {Promise<Object>} The stored order including its assigned _id
 */
export async function createOrder(details) {
    let db = getDb()
    let items = []

    // Convert each service identifier into a MongoDB ObjectId
    for (let item of details.items) {
        items.push({
            ...item,
            serviceId: toObjectId(item.serviceId)
        })
    }

    let order = {
        ...details,
        customerId: toObjectId(details.customerId),
        items: items
    }

    await db.collection('orders').insertOne(order)

    return order
}

/**
 * Find a customer using their email address and password.
 * @param {string} email The email address
 * @param {string} password The plain text password
 * @returns {Promise<Object|null>} The customer or null if credentials do not match
 */
export async function findCustomerByCredentials(email, password) {
    let db = getDb()

    return await db.collection('customers').findOne({
        email: email,
        password: password
    })
}

/**
 * Find a shop staff user using their email address and password.
 * @param {string} email The email address
 * @param {string} password The plain text password
 * @returns {Promise<Object|null>} The staff user or null if credentials do not match
 */
export async function findStaffByCredentials(email, password) {
    let db = getDb()

    return await db.collection('staff_users').findOne({
        email: email,
        password: password
    })
}

/**
 * Store a new session.
 * @param {Object} session Contains sessionId, userId, userType, email and expiry
 * @returns {Promise<void>}
 */
export async function createSession(session) {
    let db = getDb()
    await db.collection('sessions').insertOne({ ...session })
}

/**
 * Find a session using the ID stored in the browser cookie.
 * @param {string} sessionId The session identifier
 * @returns {Promise<Object|null>} The session or null if it does not exist
 */
export async function getSession(sessionId) {
    let db = getDb()

    return await db.collection('sessions').findOne({
        sessionId: sessionId
    })
}

/**
 * Remove a session when a user logs out or the session expires.
 * @param {string} sessionId The session identifier
 * @returns {Promise<void>}
 */
export async function deleteSession(sessionId) {
    let db = getDb()

    await db.collection('sessions').deleteOne({
        sessionId: sessionId
    })
}

/**
 * Change the time at which a session expires.
 * @param {string} sessionId The session identifier
 * @param {Date} expiry The new expiry time
 * @returns {Promise<void>}
 */
export async function updateSessionExpiry(sessionId, expiry) {
    let db = getDb()

    await db.collection('sessions').updateOne(
        { sessionId: sessionId },
        { $set: { expiry: expiry } }
    )
}

/**
 * Update the pickup location image associated with a customer.
 * Only the filename is stored in MongoDB. The actual image is
 * stored in the server's photos directory.
 * @param {string} customerId The customer's unique identifier
 * @param {string} filename The server-generated image filename
 * @returns {Promise<Object|null>} The customer record before the update
 */
export async function updatePickupPhoto(customerId, filename) {
    let id = toObjectId(customerId)

    if (!id) {
        return null
    }

    let db = getDb()

    // Return the previous record so the old image can be deleted
    return await db.collection('customers').findOneAndUpdate(
        { _id: id },
        { $set: { pickupPhoto: filename } },
        {
            returnDocument: 'before',
            includeResultMetadata: false
        }
    )
}
