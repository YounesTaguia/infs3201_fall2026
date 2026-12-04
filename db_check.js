import { MongoClient, ObjectId } from 'mongodb'
import dotenv from 'dotenv'

dotenv.config()

if (!process.env.CONNECTION_STRING) {
    console.error('Set CONNECTION_STRING in .env before running this check.')
    process.exit(1)
}

const client = new MongoClient(process.env.CONNECTION_STRING, { serverSelectionTimeoutMS: 8000 })
try {
    await client.connect()
    const db = client.db('infs3201_fall2026')
    const names = ['customers', 'services', 'orders', 'staff_users', 'sessions']
    for (const name of names) {
        const count = await db.collection(name).countDocuments()
        console.log(`${name}: ${count} documents`)
    }
    const oldCustomers = await db.collection('customers').countDocuments({ customerId: { $exists: true } })
    const oldServices = await db.collection('services').countDocuments({ serviceId: { $exists: true } })
    const oldOrders = await db.collection('orders').countDocuments({ orderId: { $exists: true } })
    const unconverted = await db.collection('orders').countDocuments({ customerId: { $type: 'string' } })
    console.log(`Legacy IDs: ${oldCustomers} customers, ${oldServices} services, ${oldOrders} orders`)
    console.log(`Orders with legacy customer references: ${unconverted}`)
    if (oldCustomers || oldServices || oldOrders || unconverted) {
        process.exitCode = 1
        console.log('Backup the database and review db_transform.js before running it once.')
    } else {
        console.log('No legacy ID fields detected.')
    }
} catch (error) {
    process.exitCode = 1
    console.error('Database check failed:', error.message)
} finally {
    await client.close()
}
