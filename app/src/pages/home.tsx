import { Navbar } from '../components/navbar'
import Chip from '../components/ui/chip'
import { Container } from '../components/ui/container'

export const Home = () => {
  return (
    <div>
        <Navbar/>
        <Container size="md">
          <p>Welcome to the Home Page</p>
          <Chip className="bg-blue-100 text-blue-800">Sample Chip</Chip>
        </Container>
    </div>
  )
}
