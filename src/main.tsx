import { createRoot } from 'react-dom/client'
import '@fontsource/ibm-plex-sans-thai/400.css'
import '@fontsource/ibm-plex-sans-thai/500.css'
import '@fontsource/ibm-plex-sans-thai/600.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@/styles.css'
import { App } from '@/app/App'

createRoot(document.getElementById('root')!).render(<App />)
