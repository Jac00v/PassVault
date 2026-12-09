import { mount } from 'svelte';
import App from './App.svelte';
import './styles.css';
import { applyInitialTheme } from './themes';

applyInitialTheme();
mount(App, { target: document.getElementById('app')! });
