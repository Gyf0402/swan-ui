import { createContext, useContext } from 'react'

// Set only while a gallery card is showing its live hover preview. Demo
// components can use this to run their own showcase loop without affecting
// the full detail page.
export const PreviewPlayback = createContext(false)
export const usePreviewPlayback = () => useContext(PreviewPlayback)
