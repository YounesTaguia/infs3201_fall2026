
import express from 'express'
import { engine } from 'express-handlebars'
import dotenv from 'dotenv'
import cookieParser from 'cookie-parser'
import * as business from './business.js'
import { createInvoice } from './invoice.js'
import { sendInvoice } from './email.js'
import { mkdir } from 'fs/promises'
import fileUpload from 'express-fileupload'
import path from 'path'

// Load environment variables from the .env file
dotenv.config()

const app = express()
const PORT = Number(process.env.PORT) || 8000

// Configure the Handlebars template engine
app.engine('handlebars', engine({
    helpers: {
        // Convert status names to lowercase for CSS classes
        lower: (text) => String(text).toLowerCase()
    }
}))

app.set('view engine', 'handlebars')
app.set('views', './views')

// Configure static files, form processing and cookies
app.use(express.static('public'))
app.use(express.urlencoded({ extended: false }))
app.use(cookieParser())

/**
 * Retrieves the current user's session using their session cookie.
 * Extends valid sessions and makes user information available to views.
 * @param {Object} req Express request
 * @param {Object} res Express response
 * @param {Function} next Next middleware function
 * @returns {Promise<void>}
 */
app.use(async (req, res, next) => {
    req.session = await business.getSession(req.cookies.sessionId)

    if (req.session) {
        // Extend the session cookie when the session is still valid
        res.cookie('sessionId', req.session.sessionId, {
            httpOnly: true,
            sameSite: 'lax',
            maxAge: business.getSessionLength()
        })
    }

    // Determine which navigation links should be displayed
    res.locals.isCustomer = req.session?.userType === 'customer'
    res.locals.isStaff = req.session?.userType === 'staff'

    next()
})

/**
 * Creates middleware that restricts access to a specific user type.
 * Unauthenticated users are redirected to the login page.
 * @param {string} userType Either customer or staff
 * @returns {Function} Express middleware function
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
 * Returns the dashboard route for a particular user type.
 * @param {string} userType The type of authenticated user
 * @returns {string} Dashboard URL
 */
function dashboardFor(userType) {
    return userType === 'staff'
        ? '/staff-dashboard'
        : '/customer-dashboard'
}

// Create separate access control middleware for each user type
const requireCustomer = requireUserType('customer')
const requireStaff = requireUserType('staff')

/**
 * Validates and trims a string received from a request.
 * Rejects empty strings, arrays and other invalid values.
 * @param {*} value Value received from the request
 * @returns {string|null} Valid string or null
 */
function cleanString(value) {
    if (typeof value !== 'string') {
        return null
    }

    let trimmed = value.trim()

    return trimmed === '' ? null : trimmed
}

/**
 * Displays the application's landing page.
 * @param {Object} req Express request
 * @param {Object} res Express response
 * @returns {void}
 */
app.get('/', (req, res) => {
    res.render('landing')
})

/**
 * Displays the customer search form for staff members.
 * @param {Object} req Express request
 * @param {Object} res Express response
 * @returns {void}
 */
app.get('/customer', requireStaff, (req, res) => {
    res.render('customer')
})

/**
 * Searches for a customer using their phone number.
 * Displays customer orders and pickup location image.
 * @param {Object} req Express request
 * @param {Object} res Express response
 * @returns {Promise<void>}
 */
app.get('/find-results', requireStaff, async (req, res) => {
    let phone = cleanString(req.query.customer_number)

    if (!phone) {
        res.status(400).render('customer', {
            message: 'Please enter a customer phone number.'
        })
        return
    }

    let customer = await business.getCustomerByPhone(phone)

    if (!customer) {
        res.status(404).render('customer', {
            message: 'Customer not found.'
        })
        return
    }

    // Pass customer information to the search results view
    res.render('customer_orders', {
        customer: customer,
        customerId: String(customer._id)
    })
})

/**
 * Displays the available laundry services.
 * Only authenticated users can access this page.
 * @param {Object} req Express request
 * @param {Object} res Express response
 * @returns {Promise<void>}
 */
app.get('/services', async (req, res) => {
    if (!req.session) {
        res.redirect('/login')
        return
    }

    let services = await business.getServices()
    res.render('services', { services: services })
})

/**
 * Displays all laundry orders for staff members.
 * @param {Object} req Express request
 * @param {Object} res Express response
 * @returns {Promise<void>}
 */
app.get('/staff-dashboard', requireStaff, async (req, res) => {
    let orders = await business.getAllOrders()
    res.render('staff_dashboard', { orders: orders })
})

/**
 * Displays the form used to update an order's status.
 * @param {Object} req Express request containing the order ID
 * @param {Object} res Express response
 * @returns {Promise<void>}
 */
app.get('/update-status', requireStaff, async (req, res) => {
    let orderId = cleanString(req.query.order)
    let order = orderId ? await business.getOrderDetails(orderId) : null

    if (!order) {
        res.status(404).render('notfound', {
            message: 'That order does not exist.'
        })
        return
    }

    let statuses = []

    // Build the status options and select the current status
    for (let name of business.getStatusList()) {
        statuses.push({
            name: name,
            selected: name === order.status
        })
    }

    res.render('update_status', {
        order: order,
        statuses: statuses
    })
})

/**
 * Updates the status of a laundry order.
 * Generates and emails a PDF invoice when an order changes
 * from Washing to Ready.
 * @param {Object} req Express request containing order ID and status
 * @param {Object} res Express response
 * @returns {Promise<void>}
 */
app.post('/update-status', requireStaff, async (req, res) => {
    let orderId = cleanString(req.body?.orderId)
    let newStatus = cleanString(req.body?.status)

    // Retrieve the order before changing its status
    let order = orderId
        ? await business.getOrderDetails(orderId)
        : null

    if (!order) {
        res.status(404).render('notfound', {
            message: 'That order does not exist.'
        })
        return
    }

    // Update the order using the existing business logic
    let success = newStatus
        ? await business.updateOrderStatus(orderId, newStatus)
        : false

    if (!success) {
        res.status(400).send('Invalid State')
        return
    }

    // Only send an invoice when the order changes from Washing to Ready
    if (order.status === 'Washing' && newStatus === 'Ready') {
        try {
            // Retrieve the customer associated with the order
            let customer = await business.getCustomerInformation(
                order.customerId
            )

            // Create a private directory for generated invoices
            await mkdir('invoices', { recursive: true })

            let filePath = 'invoices/invoice-' + orderId + '.pdf'

            // Generate the PDF using the order information
            await createInvoice(orderId, filePath)

            // Send the invoice to the customer's email address
            await sendInvoice(customer.email, orderId, filePath)

        } catch (error) {
            console.error('Invoice error:', error.message)

            res.status(500).send(
                'Status updated, but invoice delivery failed.'
            )
            return
        }
    }

    // Redirect to prevent duplicate form submissions when refreshing
    res.redirect('/staff-dashboard')
})

/**
 * Displays the login form.
 * @param {Object} req Express request
 * @param {Object} res Express response
 * @returns {void}
 */
app.get('/login', (req, res) => {
    res.render('login')
})

/**
 * Authenticates a customer or staff member.
 * Creates a session cookie when the credentials are valid.
 * @param {Object} req Express request containing login credentials
 * @param {Object} res Express response
 * @returns {Promise<void>}
 */
app.post('/login', async (req, res) => {
    let email = cleanString(req.body?.email)
    let password = cleanString(req.body?.password)

    let session = email && password
        ? await business.login(email, password)
        : null

    if (!session) {
        res.status(401).render('login', {
            message: 'Invalid email or password.'
        })
        return
    }

    // Store the session ID in an HTTP-only cookie
    res.cookie('sessionId', session.sessionId, {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: business.getSessionLength()
    })

    // Redirect the user according to their role
    res.redirect(dashboardFor(session.userType))
})

/**
 * Displays the authenticated customer's dashboard.
 * Includes their orders and current pickup location image.
 * @param {Object} req Express request containing the user session
 * @param {Object} res Express response
 * @returns {Promise<void>}
 */
app.get('/customer-dashboard', requireCustomer, async (req, res) => {
    // Retrieve the customer ID from the authenticated session
    let customer = await business.getCustomerInformation(
        String(req.session.userId)
    )

    if (!customer) {
        res.status(404).render('notfound', {
            message: 'Your customer record could not be found.'
        })
        return
    }

    res.render('customer_dashboard', {
        orders: customer.orders,
        customer: customer,
        customerId: String(customer._id),
        message: req.query.uploaded === '1'
            ? 'Image uploaded successfully.'
            : null
    })
})

/**
 * Allows a customer to upload or replace their pickup location image.
 * Only one JPG image with a maximum size of 2 MB is accepted.
 * @param {Object} req Express request containing the uploaded file
 * @param {Object} res Express response
 * @returns {Promise<void>}
 */
app.post('/upload-photo', requireCustomer, fileUpload({
    limits: {
        fileSize: 2 * 1024 * 1024,
        files: 1
    },
    abortOnLimit: true
}), async (req, res) => {
    let photo = req.files?.photo

    // Ensure that the customer uploaded one image
    if (!photo || Array.isArray(photo)) {
        res.status(400).send('Please select one JPG image.')
        return
    }

    let extension = path.extname(photo.name).toLowerCase()

    // Validate the file extension and MIME type
    if (extension !== '.jpg' || photo.mimetype !== 'image/jpeg') {
        res.status(400).send('Only JPG images are allowed.')
        return
    }

    // Reject files larger than 2 MB
    if (photo.truncated || photo.size > 2 * 1024 * 1024) {
        res.status(413).send('Maximum file size is 2 MB.')
        return
    }

    let data = photo.data

    // Check the JPEG signature to reject incorrectly renamed files
    if (data.length < 4 ||
        data[0] !== 255 ||
        data[1] !== 216 ||
        data[2] !== 255 ||
        data[data.length - 2] !== 255 ||
        data[data.length - 1] !== 217) {
        res.status(400).send('Invalid JPG image.')
        return
    }

    // Use the session's customer ID to prevent uploads to other accounts
    await business.savePickupPhoto(
        String(req.session.userId),
        photo
    )

    // Return to the dashboard after a successful upload
    res.redirect('/customer-dashboard?uploaded=1')
})

/**
 * Securely displays a customer's pickup location image.
 * Customers can only view their own images.
 * Staff members can view customer images for order management.
 * Unauthenticated users are denied access.
 * @param {Object} req Express request containing the customer ID
 * @param {Object} res Express response
 * @returns {Promise<void>}
 */
app.get('/pickup-photo/:customerId', async (req, res) => {
    // Reject requests from users without an authenticated session
    if (!req.session) {
        res.status(401).send('Login required.')
        return
    }

    let customerId = cleanString(req.params.customerId)

    // Verify that a customer is requesting their own image
    if (req.session.userType !== 'staff') {
        if (req.session.userType !== 'customer' ||
            String(req.session.userId) !== customerId) {
            res.status(403).send('Access denied.')
            return
        }
    }

    // Retrieve the image filename stored in MongoDB
    let customer = await business.getCustomerInformation(customerId)

    if (!customer || !customer.pickupPhoto) {
        res.status(404).send('Image not found.')
        return
    }

    let filename = customer.pickupPhoto

    // Validate the server-generated filename to prevent unsafe paths
    if (!/^[a-f0-9-]{36}\.jpg$/.test(filename)) {
        res.status(404).send('Image not found.')
        return
    }

    // Prevent private images from being cached by the browser
    res.set('Cache-Control', 'private, no-store')

    // Prevent the browser from interpreting the file as another type
    res.set('X-Content-Type-Options', 'nosniff')
    res.type('jpeg')

    // Serve the image from the protected photos directory
    res.sendFile(filename, {
        root: path.resolve('photos')
    })
})

/**
 * Logs out the authenticated user.
 * Removes the database session and clears the session cookie.
 * @param {Object} req Express request
 * @param {Object} res Express response
 * @returns {Promise<void>}
 */
app.get('/logout', async (req, res) => {
    await business.logout(req.cookies.sessionId)
    res.clearCookie('sessionId')
    res.redirect('/login')
})

/**
 * Handles requests for routes that do not exist.
 * @param {Object} req Express request
 * @param {Object} res Express response
 * @returns {void}
 */
app.use((req, res) => {
    res.status(404).render('notfound', {
        message: 'That page does not exist.'
    })
})

/**
 * Handles unexpected application errors.
 * Prevents internal error details from being exposed to users.
 * @param {Error} err The application error
 * @param {Object} req Express request
 * @param {Object} res Express response
 * @param {Function} next Next middleware function
 * @returns {void}
 */
app.use((err, req, res, next) => {
    console.error(err)

    if (res.headersSent) {
        next(err)
        return
    }

    res.status(500).render('notfound', {
        message: 'Something went wrong. Please try again.'
    })
})

// Start the Express web server
app.listen(PORT, () => {
    console.log(`Server running at http://127.0.0.1:${PORT}`)
})
