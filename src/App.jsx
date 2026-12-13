import './App.css'
import { Routes, Route } from 'react-router'
import Home from './pages/Home'
import Start from './pages/Start'
import Signin from './pages/Signin'
import Signup from './pages/Signup'
import Mypage from './pages/Mypage'
import RequireAuth from './components/RequireAuth'

function App() {

  return (
    <>
      <Routes>
        <Route path='/' element={<RequireAuth redirectTo="/start"><Home /></RequireAuth>} />
        <Route path='/start' element={<Start/>}/>
        <Route path='/signin' element={<Signin/>}/>
        <Route path='/signup' element={<Signup/>}/>
        <Route path='/mypage' element={<RequireAuth><Mypage /></RequireAuth>} />
      </Routes>
    </>
  )
}

export default App
