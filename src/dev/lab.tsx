import './tauriStub';
import { createRoot } from 'react-dom/client';
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/500.css';
import '../index.css';
import { AnimationLab } from './AnimationLab';

createRoot(document.getElementById('root')!).render(<AnimationLab />);
