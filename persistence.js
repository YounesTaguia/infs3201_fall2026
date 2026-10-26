
import { MongoClient } from 'mongodb'

let databasePromise = null

async function getDatabase() {
    if (!databasePromise) {
        const client = new MongoClient(process.env.MONGODB_URI)

        databasePromise = client.connect()
            .then(() => client.db('infs3201_fall2026'))
            .catch(error => {
                databasePromise = null
                throw error
            })
    }

    return await databasePromise
}

export async function getServices() {
    let db = await getDatabase()
    return await db.collection('services').find({}).toArray()
}

export async function getCustomerInformation(cid) {
    let db = await getDatabase()
    return await db.collection('customers').findOne({
        customerId: cid
    })
}

export async function getCustomerOrders(cid) {
    let db = await getDatabase()

    let orders = await db.collection('orders')
        .find({ customerId: cid })
        .toArray()

    let result = []

    for (let ord of orders) {
        let total = 0

        for (let item of ord.items) {
            let price = await getServicePrice(item.serviceId)

            if (price !== null) {
                total += price * item.quantity
            }
        }

        result.push({
            order: ord.orderId,
            date: ord.orderDate,
            status: ord.status,
            total: total
        })
    }

    return result
}

export async function getService(sid) {
    let db = await getDatabase()
    return await db.collection('services').findOne({
        serviceId: sid
    })
}

async function getServicePrice(sid) {
    let service = await getService(sid)

    if (!service) {
        return null
    }

    return service.price
}

export async function getOrderDetails(oid) {
    let db = await getDatabase()
    return await db.collection('orders').findOne({
        orderId: oid
    })
}

async function getNextOrderId() {
    let db = await getDatabase()

    let latestOrder = await db.collection('orders')
        .find({ orderId: /^O\d+$/ })
        .sort({ orderId: -1 })
        .limit(1)
        .next()

    if (!latestOrder) {
        return 'O001'
    }

    let number = Number(latestOrder.orderId.substring(1))

    return 'O' + String(number + 1).padStart(3, '0')
}

export async function updateOrderStatus(orderId, newStatus) {
    let db = await getDatabase()

    let result = await db.collection('orders').updateOne(
        { orderId: orderId },
        { $set: { status: newStatus } }
    )

    return result.matchedCount > 0
}

export async function createOrder(details) {
    let db = await getDatabase()

    let newId = await getNextOrderId()

    details.orderId = newId

    await db.collection('orders').insertOne(details)

    return details
}

export async function getAllOrders() {
    let db = await getDatabase()
    return await db.collection('orders').find({}).toArray()
}
