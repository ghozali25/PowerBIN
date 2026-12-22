import { mount } from 'svelte'
import './app.css'
import App from './App.svelte'

const target = document.getElementById('app')
if (!target) {
  throw new Error('PowerBIN: #app mount point is missing from index.html')
}

target.replaceChildren() // drop the boot skeleton from index.html
const app = mount(App, { target })

export default app
