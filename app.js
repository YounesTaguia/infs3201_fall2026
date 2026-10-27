
import express from 'express'
import { engine } from 'express-handlebars'
import dotenv from 'dotenv'
import * as business from './business.js'

dotenv.config()

const app = express()

app.engine('handlebars', engine())
app.set('view engine', 'handlebars')
app.set('views', './views')

app.use(express.urlencoded({ extended: false }))
app.use(express.static('public'))

app.get('/', (req, res) => {
    res.render('home')
})

app.get('/services', async (req, res) => {
    try {
        let services = await business.getServices()

        res.render('services', { services })
    }
    catch (error) {
        console.error(error)
        res.status(500).send('Unable to load services')
    }
})

app.get('/customer', async (req, res) => {
    let customerId = typeof req.query.customerId === 'string'
        ? req.query.customerId.trim()
        : ''

    if (req.query.customerId === undefined) {
        return res.render('customer')
    }

    if (!customerId) {
        return res.render('customer', {
            error: 'Please enter a customer ID'
        })
    }

    try {
        let customer = await business.getCustomerInformation(customerId)

        if (!customer) {
            return res.render('customer', {
                customerId,
                error: 'Customer not found'
            })
        }

        res.render('customer', {
            customerId,
            customer
        })
    }
    catch (error) {
        console.error(error)
        res.status(500).render('customer', {
            customerId,
            error: 'Unable to retrieve customer information'
        })
    }
})

app.get('/orders', async (req, res) => {
    try {
        let orders = await business.getAllOrders()

        res.render('orders', {
            orders
        })
    }
    catch (error) {
        console.error(error)
        res.status(500).send('Unable to load orders')
    }
})

app.get('/orders/:orderId/status', async (req, res) => {
    try {
        let order = await business.getOrderDetails(req.params.orderId)

        if (!order) {
            return res.status(404).send(
                'Order not found. <a href="/orders">Back to Orders</a>'
            )
        }

        res.render('updateStatus', {
            order
        })
    }
    catch (error) {
        console.error(error)
        res.status(500).send('Unable to load order')
    }
})

app.post('/orders/:orderId/status', async (req, res) => {
    try {
        let orderId = req.params.orderId
        let newStatus = req.body.status

        let order = await business.getOrderDetails(orderId)

        if (!order) {
            return res.status(404).send(
                'Order not found. <a href="/orders">Back to Orders</a>'
            )
        }

        let result = await business.updateOrderStatus(orderId, newStatus)

        if (!result) {
            return res.status(400).render('updateStatus', {
                order,
                error: 'Invalid State'
            })
        }

        res.redirect(303, '/orders')
    }
    catch (error) {
        console.error(error)
        res.status(500).send('Unable to update order status')
    }
})

app.listen(3000, () => {
    console.log('Server running at http://localhost:3000')
})
