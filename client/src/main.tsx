import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { App } from './App.tsx';
import '@fontsource-variable/manrope';
import '@fontsource/chakra-petch/600.css';
import '@fontsource/chakra-petch/700.css';
import './styles.css';
import './store.css';
import './staff.css';

createRoot(document.getElementById('root')!).render(<BrowserRouter><App /></BrowserRouter>);
