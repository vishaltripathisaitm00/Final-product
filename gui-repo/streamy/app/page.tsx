import React from 'react'
import Header from '@/components/Header'
import { Demo } from '@/components/ui/demo'

const page = () => {
  return (
    <div className='h-screen w-full overflow-hidden overflow-x-hidden flex flex-col'>
      <Header />
      <Demo />
    </div>
  )
}

export default page
