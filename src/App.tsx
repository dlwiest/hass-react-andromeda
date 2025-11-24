import { Outlet } from '@tanstack/react-router'
import { Sidebar } from './components/Sidebar'
import { Header } from './components/Header'
import styles from './App.module.css'

const App = () => {
  return (
    <div className={styles.outerContainer}>
      <div
        className={styles.statusBar}
        style={{ height: 'env(safe-area-inset-top)' }}
      />

      <div className={styles.mainContainer}>
        <Sidebar />
        <div className={styles.contentArea}>
          <Header />
          <div className={styles.pageContent}>
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  )
}

export default App
