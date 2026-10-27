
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


app.listen(3000, () => {
    console.log('Server running at http://localhost:3000')
})
