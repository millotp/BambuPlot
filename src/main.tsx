import './app.css';
import {startTheme, UIProvider} from '@millotp/bobine';
import {StrictMode} from 'react';
import {createRoot} from 'react-dom/client';
import {App} from './app/app.tsx';

startTheme('dark');
createRoot(document.getElementById('root')!).render(<StrictMode><UIProvider><App/></UIProvider></StrictMode>);
