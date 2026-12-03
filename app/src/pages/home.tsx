import { Navbar } from "../components/navbar";
import Chip from "../components/ui/chip";
import { Container } from "../components/ui/container";

export const Home = () => {
  return (
    <div>
      <Navbar />
      <Container size="md">
        <section>
          <div>
            <Chip className="bg-blue-100 text-blue-800">Sample Chip</Chip>
            <h1 className="text-[42px] font-bold text-heading">Know your API is down before your users do.</h1>
          </div>
        </section>
      </Container>
    </div>
  );
};
