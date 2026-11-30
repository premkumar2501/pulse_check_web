import { Button } from "./ui/button";

export const Navbar = () => {
  return (
    <nav className="text-white px-6 py-4 flex justify-between items-center">
      <div className="flex items-center">
        <img src="/images/logo.png" alt="Logo" className="h-8 w-8 mr-2" />
        <span className="font-bold text-lg text-heading">Pulse</span>
        <span className="font-bold text-lg text-primary">Check</span>
      </div>
      <div className="flex space-x-6 items-center">
        <p className="text-text-secondary text-sm">Features</p>
        <p className="text-text-secondary text-sm">How it Works</p>
        <p className="text-text-secondary text-sm">Pricing</p>
        <p className="text-text-secondary text-sm">Log in</p>
        <Button variant="contained" size="sm">
          Sign up
        </Button>
      </div>
    </nav>
  );
};
