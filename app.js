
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


app.listen(3000, () => {
    console.log('Server running at http://localhost:3000')
})
