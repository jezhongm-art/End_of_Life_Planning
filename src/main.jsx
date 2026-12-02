import React from 'react'
import ReactDOM from 'react-dom/client'
import { createHashRouter, Navigate, RouterProvider } from 'react-router-dom'
import { AppProvider } from './shared/context/AppContext'
import App from './App'
import './shared/styles/global.css'

import Home from './memberA/Home'
import Guide from './memberA/Guide'
import SurveyTopics from './memberA/SurveyTopics'
import SurveyQuestions from './memberA/SurveyQuestions'
import SurveyResult from './memberA/SurveyResult'
import WishList from './memberA/WishList'
import More from './memberA/More'

import ItemList from './memberB/ItemList'
import ItemDetail from './memberB/ItemDetail'
import ItemInfo from './memberB/ItemInfo'
import Memories from './memberB/Memories'
import FamilyTalk from './memberB/FamilyTalk'
import FamilyRoom from './memberB/FamilyRoom'

import Settings from './memberC/Settings'

const router = createHashRouter([
  {
    path: '/',
    element: <App />,
    children: [
      { index: true, element: <Home /> },
      { path: 'guide', element: <Guide /> },
      { path: 'survey', element: <SurveyTopics /> },
      { path: 'survey/q', element: <SurveyQuestions /> },
      { path: 'survey/result', element: <SurveyResult /> },
      { path: 'wishes', element: <WishList /> },
      { path: 'more', element: <More /> },
      { path: 'items', element: <ItemList /> },
      { path: 'items/detail', element: <ItemDetail /> },
      { path: 'items/info', element: <ItemInfo /> },
      { path: 'memories', element: <Memories /> },
      { path: 'family', element: <FamilyTalk /> },
      { path: 'family-room', element: <FamilyRoom /> },
      { path: 'settings', element: <Settings /> },
      { path: '*', element: <Navigate to="/" replace /> }
    ]
  }
])

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <AppProvider>
      <RouterProvider router={router} />
    </AppProvider>
  </React.StrictMode>
)
