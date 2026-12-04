/**
 * ONE-TIME maintenance utility - NOT part of the web application.
 *
 * Adds the user accounts needed for logging in (Assignment 4, Part 3):
 *   - sets a plain text password on every customer (matched by email address)
 *   - creates the staff_users collection with the shop users (email and password only)
 *
 * The accounts are listed in users.md.  Run it once:   node db_add_users.js
 * Running it again just sets the same passwords again, it does not create duplicates.
 */
import { MongoClient } from 'mongodb'
import dotenv from 'dotenv'

dotenv.config()

const DATABASE_NAME = 'infs3201_fall2026'

const CUSTOMER_PASSWORDS = {
    'ahmed.alkuwari@example.com': 'ahmed123',
    'fatima.almarri@example.com': 'fatima123',
    'khalid.almohannadi@example.com': 'khalid123',
    'mariam.alsulaiti@example.com': 'mariam123',
    'mohammed.alhajri@example.com': 'mohammed123'
}

const STAFF = [
    { email: 'staff1@laundry.example.com', password: 'staff123' },
    { email: 'staff2@laundry.example.com', password: 'staff456' }
]

async function main() {
    if (!process.env.CONNECTION_STRING) throw new Error('CONNECTION_STRING is missing from .env')
    let client = new MongoClient(process.env.CONNECTION_STRING)
    try {
        let db = client.db(DATABASE_NAME)
        let unmatched = []
        for (let [email, password] of Object.entries(CUSTOMER_PASSWORDS)) {
            let result = await db.collection('customers').updateOne({ email: email }, { $set: { password: password } })
            if (result.matchedCount === 0) {
                unmatched.push(email)
                console.warn(`No matching customer: ${email}`)
            }
        }
        for (let s of STAFF) {
            await db.collection('staff_users').updateOne({ email: s.email }, { $set: { password: s.password } }, { upsert: true })
        }
        if (unmatched.length) {
            console.warn(`Warning: ${unmatched.length} customer accounts were not matched. Check the customer emails and users.md.`)
            process.exitCode = 1
        }
        console.log('Matching customer passwords updated and staff users created.')
    } finally {
        await client.close()
    }
}

main().catch(err => {
    console.error('Failed:', err.message)
    process.exitCode = 1
})
