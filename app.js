import express from 'express'
import { engine } from 'express-handlebars'
import dotenv from 'dotenv'
import cookieParser from 'cookie-parser'
import * as business from './business.js'
import { createInvoice } from './invoice.js'
import { sendInvoice } from './email.js'
import { mkdir } from 'fs/promises'

dotenv.config()

const app = express()
const PORT = Number(process.env.PORT) || 8000

app.engine('handlebars', engine({
    helpers: {
        // Turn a status such as "Washing" into "washing" so it can be used in a CSS class name
        lower: (text) => String(text).toLowerCase()
    }
}))
app.set('view engine', 'handlebars')
app.set('views', './views')

app.use(express.static('public'))
app.use(express.urlencoded({ extended: false }))
app.use(cookieParser())

/**
 * Look up the session named by the cookie (if any), extend it, and make it available to the
 * routes as req.session.  req.session is null when nobody is logged in or the session has expired.
 */
app.use(async (req, res, next) => {
    req.session = await business.getSession(req.cookies.sessionId)
    if (req.session) {
        // The session was extended, so extend the cookie in the browser as well
        res.cookie('sessionId', req.session.sessionId, {
            httpOnly: true,
            sameSite: 'lax',
            maxAge: business.getSessionLength()
        })
    }
    // Used by the layout to choose which navigation menu to show
    res.locals.isCustomer = req.session?.userType === 'customer'
    res.locals.isStaff = req.session?.userType === 'staff'
    next()
})

/**
 * Build a route guard that only lets a logged in user of the given type continue.
 * Anyone who is not logged in is sent to the login page, and a logged in user of the other
 * type is sent to their own dashboard.
 * @param {string} userType Either 'customer' or 'staff'
 * @returns An Express middleware function
 */
function requireUserType(userType) {
    return (req, res, next) => {
        if (!req.session) {
            res.redirect('/login')
            return
        }
        if (req.session.userType !== userType) {
            res.redirect(dashboardFor(req.session.userType))
            return
        }
        next()
    }
}

/**
 * Get the address of the dashboard for a type of user.
 * @param {string} userType Either 'customer' or 'staff'
 * @returns The path of that user's dashboard
 */
function dashboardFor(userType) {
    return userType === 'staff' ? '/staff-dashboard' : '/customer-dashboard'
}

const requireCustomer = requireUserType('customer')
const requireStaff = requireUserType('staff')

/**
 * Query string and form values can be arrays or objects if someone edits the URL by hand.
 * Only accept a plain, non-empty string.
 * @param {*} value The value taken from req.query or req.body
 * @returns The trimmed string, or null if the value is not usable
 */
function cleanString(value) {
    if (typeof value !== 'string') {
        return null
    }
    let trimmed = value.trim()
    return trimmed === '' ? null : trimmed
}

app.get('/', (req, res) => {
    res.render('landing')
})

app.get('/customer', requireStaff, (req, res) => {
    res.render('customer')
})

app.get('/find-results', requireStaff, async (req, res) => {
    let phone = cleanString(req.query.customer_number)
    if (!phone) {
        res.status(400).render('customer', { message: 'Please enter a customer phone number.' })
        return
    }
    let customer = await business.getCustomerByPhone(phone)
    if (!customer) {
        res.status(404).render('customer', { message: `No customer with phone number ${phone} was found.` })
        return
    }
    res.render('customer_orders', { customer: customer })
})

app.get('/services', async (req, res) => {
    if (!req.session) {
        res.redirect('/login')
        return
    }
    let services = await business.getServices()
    res.render('services', { services: services })
})

app.get('/staff-dashboard', requireStaff, async (req, res) => {
    let orders = await business.getAllOrders()
    res.render('staff_dashboard', { orders: orders })
})

app.get('/update-status', requireStaff, async (req, res) => {
    let orderId = cleanString(req.query.order)
    let order = orderId ? await business.getOrderDetails(orderId) : null
    if (!order) {
        res.status(404).render('notfound', { message: 'That order does not exist.' })
        return
    }
    let statuses = business.getStatusList().map(name => ({
        name: name,
        selected: name === order.status
    }))
    res.render('update_status', { order: order, statuses: statuses })
})

app.post('/update-status', requireStaff, async (req, res) => {
    let orderId = cleanString(req.body?.orderId)
    let newStatus = cleanString(req.body?.status)
    let order = orderId ? await business.getOrderDetails(orderId) : null

    if (!order) {
        res.status(404).render('notfound', {
            message: 'That order does not exist.'
        })
        return
    }

    let success = newStatus ? await business.updateOrderStatus(orderId, newStatus) : false

    if (!success) {
        res.status(400).send('Invalid State')
        return
    }

    if (order.status === 'Washing' && newStatus === 'Ready') {
        try {
            let customer = await business.getCustomerInformation(order.customerId)

            await mkdir('invoices', { recursive: true })

            let filePath = 'invoices/invoice-' + orderId + '.pdf'

            await createInvoice(orderId, filePath)
            await sendInvoice(customer.email, orderId, filePath)
        } catch (error) {
            console.error('Invoice error:', error.message)
            res.status(500).send('Status updated, but invoice delivery failed.')
            return
        }
    }

    res.redirect('/staff-dashboard')
})

app.get('/login', (req, res) => {
    res.render('login')
})

app.post('/login', async (req, res) => {
    let email = cleanString(req.body?.email)
    let password = cleanString(req.body?.password)
    let session = email && password ? await business.login(email, password) : null
    if (!session) {
        res.status(401).render('login', { message: 'Invalid email or password.' })
        return
    }
    res.cookie('sessionId', session.sessionId, {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: business.getSessionLength()
    })
    res.redirect(dashboardFor(session.userType))
})

app.get('/customer-dashboard', requireCustomer, async (req, res) => {
    let customer = await business.getCustomerInformation(String(req.session.userId))
    if (!customer) {
        res.status(404).render('notfound', { message: 'Your customer record could not be found.' })
        return
    }
    res.render('customer_dashboard', { orders: customer.orders })
})

app.get('/logout', async (req, res) => {
    await business.logout(req.cookies.sessionId)
    res.clearCookie('sessionId')
    res.redirect('/login')
})

// Anything that did not match a route above
app.use((req, res) => {
    res.status(404).render('notfound', { message: 'That page does not exist.' })
})

// Last resort so that an unexpected error (for example the database being unavailable)
// shows a message instead of crashing the application
app.use((err, req, res, next) => {
    console.error(err)
    res.status(500).render('notfound', { message: 'Something went wrong. Please try again.' })
})

app.listen(PORT, () => {
    console.log(`Server running at http://127.0.0.1:${PORT}`)
})
