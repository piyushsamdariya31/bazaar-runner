import React from "react";
import { BrowserRouter as Router, Routes, Route, Link } from "react-router-dom";
import { motion } from "framer-motion";

// Main App Entry
export default function FootballRunClubApp() {
  return (
    <Router>
      <div className="min-h-screen bg-black text-white font-sans">
        <NavBar />
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/about" element={<About />} />
          <Route path="/schedule" element={<Schedule />} />
          <Route path="/gallery" element={<Gallery />} />
          <Route path="/members" element={<Members />} />
          <Route path="/join" element={<Join />} />
        </Routes>
        <Footer />
      </div>
    </Router>
  );
}

// ---------------- NAVBAR ----------------
function NavBar() {
  return (
    <nav className="px-6 md:px-12 py-6 flex items-center justify-between bg-black/80 sticky top-0 z-50">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 bg-green-800 rounded-full flex items-center justify-center font-bold">FRC</div>
        <span className="font-semibold hidden md:block">Football Run Club</span>
      </div>
      <div className="flex items-center gap-6 text-sm">
        <NavLink to="/">Home</NavLink>
        <NavLink to="/about">About</NavLink>
        <NavLink to="/schedule">Schedule</NavLink>
        <NavLink to="/gallery">Gallery</NavLink>
        <NavLink to="/members">Members</NavLink>
        <NavLink to="/join" className="bg-yellow-400 text-black px-4 py-2 rounded-full font-semibold">Join</NavLink>
      </div>
    </nav>
  );
}

function NavLink({ to, children, className }) {
  return (
    <Link to={to} className={`hover:text-yellow-300 ${className || ''}`}>{children}</Link>
  );
}

// ---------------- HOME PAGE ----------------
function Home() {
  return (
    <header className="relative h-[80vh] overflow-hidden">
      <video className="absolute inset-0 w-full h-full object-cover brightness-[0.5]" autoPlay loop muted playsInline>
        <source src="https://cdn.videvo.net/videvo_files/video/free/2017-08/large_watermarked/170729_05_football_1080p_preview.mp4" type="video/mp4" />
      </video>
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-black/40 to-black/70" />
      <div className="relative z-10 px-6 md:px-12 mt-24 max-w-4xl">
        <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-5xl md:text-6xl font-extrabold">Run. Train. Compete.</motion.h1>
        <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="text-lg mt-4 text-gray-200">Join the community where football meets endurance.</motion.p>
        <div className="mt-6 flex gap-4">
          <Link to="/join" className="bg-yellow-400 text-black px-6 py-3 rounded-full font-semibold">Join Now</Link>
          <Link to="/about" className="border border-gray-400 px-6 py-3 rounded-full">Learn More</Link>
        </div>
      </div>
    </header>
  );
}

// ---------------- ABOUT PAGE ----------------
function About() {
  return (
    <section className="px-6 md:px-12 py-12 max-w-6xl mx-auto">
      <h2 className="text-3xl font-bold mb-6">About Football Run Club</h2>
      <p className="text-gray-300 mb-6">We combine stamina-focused running workouts with football-specific drills. Whether you want to boost endurance, sharpen skills, or meet teammates who push you — this is your community. We focus on fitness, teamwork, and a passion for the beautiful game.</p>
      <div className="grid sm:grid-cols-3 gap-4">
        <FeatureCard title="Community" body="Friendly, supportive members of all levels." />
        <FeatureCard title="Fitness" body="Science-backed running programs to build stamina." />
        <FeatureCard title="Teamwork" body="Small-group drills to grow tactical awareness." />
      </div>
    </section>
  );
}

// ---------------- SCHEDULE PAGE ----------------
function Schedule() {
  return (
    <section className="px-6 md:px-12 py-12 bg-[#07120c] min-h-[70vh]">
      <div className="max-w-6xl mx-auto">
        <h3 className="text-2xl font-bold mb-6">Weekly Training Schedule</h3>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <ScheduleCard day="Monday" title="Tempo Run" time="6:00 AM" desc="Interval tempo: 6–8km" />
          <ScheduleCard day="Wednesday" title="Hill Repeats" time="6:00 AM" desc="Strength + power" />
          <ScheduleCard day="Friday" title="Football Drills" time="7:30 PM" desc="Ball work & tactical drills" />
          <ScheduleCard day="Saturday" title="Long Run & Scrimmage" time="7:00 AM" desc="Endurance + practice match" />
        </div>
      </div>
    </section>
  );
}

// ---------------- GALLERY PAGE ----------------
function Gallery() {
  return (
    <section className="px-6 md:px-12 py-12">
      <div className="max-w-6xl mx-auto">
        <h3 className="text-2xl font-bold mb-6">Gallery</h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {Array.from({ length: 8 }).map((_, i) => (
            <motion.div whileHover={{ scale: 1.03 }} key={i} className="rounded-xl overflow-hidden bg-gray-800">
              <img src={`https://images.unsplash.com/photo-15${i}placeholder?q=80&w=800&auto=format&fit=crop`} alt={`gallery-${i}`} className="w-full h-48 object-cover" />
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

// ---------------- MEMBERS PAGE ----------------
function Members() {
  return (
    <section className="px-6 md:px-12 py-12 bg-[#04120a] text-gray-200">
      <div className="max-w-6xl mx-auto">
        <h3 className="text-2xl font-bold mb-6">Members & Stories</h3>
        <div className="grid md:grid-cols-3 gap-6">
          <TestimonialCard name="Aisha" role="Striker" quote="FRC took my stamina to the next level — and I made great friends along the way." />
          <TestimonialCard name="Rohit" role="Midfielder" quote="Perfect mix of running and football drills. I feel faster on the pitch." />
          <TestimonialCard name="Sara" role="Coach" quote="We design workouts that transfer directly to performance in matches." />
        </div>
      </div>
    </section>
  );
}

// ---------------- JOIN PAGE ----------------
function Join() {
  return (
    <section className="px-6 md:px-12 py-12 min-h-[70vh]">
      <div className="max-w-4xl mx-auto bg-gradient-to-b from-black/60 to-black/80 rounded-2xl p-8 shadow-2xl">
        <h3 className="text-2xl font-bold mb-4">Join the Club</h3>
        <p className="text-gray-300 mb-6">Sign up for membership and get updates about training, events, and challenges.</p>
        <form className="space-y-4">
          <input className="w-full p-3 rounded-md bg-gray-900 border border-gray-700" placeholder="Full name" />
          <input className="w-full p-3 rounded-md bg-gray-900 border border-gray-700" placeholder="Email" />
          <select className="w-full p-3 rounded-md bg-gray-900 border border-gray-700">
            <option>Monthly</option>
            <option>Quarterly</option>
            <option>Annual</option>
          </select>
          <button className="bg-yellow-400 text-black px-5 py-3 rounded-full font-semibold">Join Now</button>
        </form>
      </div>
    </section>
  );
}

// ---------------- FOOTER ----------------
function Footer() {
  return (
    <footer className="bg-black border-t border-gray-800 px-6 md:px-12 py-8">
      <div className="max-w-6xl mx-auto flex flex-col md:flex-row items-center justify-between gap-6">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-green-800 rounded-full flex items-center justify-center">FRC</div>
          <div>
            <div className="font-semibold">Football Run Club</div>
            <div className="text-sm text-gray-400">Run. Train. Compete.</div>
          </div>
        </div>
        <div className="text-sm text-gray-400">contact@footballrunclub.com</div>
      </div>
    </footer>
  );
}

// ---------------- SMALL COMPONENTS ----------------
function FeatureCard({ title, body }) {
  return (
    <div className="p-4 rounded-xl bg-gradient-to-b from-gray-900 to-black border border-gray-800">
      <div className="text-yellow-300 font-bold">{title}</div>
      <div className="text-gray-300 mt-1 text-sm">{body}</div>
    </div>
  );
}

function ScheduleCard({ day, title, time, desc }) {
  return (
    <div className="p-4 rounded-xl bg-gradient-to-b from-gray-900 to-black border border-gray-800">
      <div className="flex items-center justify-between">
        <div className="text-sm text-gray-400">{day}</div>
        <div className="text-sm font-semibold text-yellow-300">{time}</div>
      </div>
      <div className="mt-2 font-semibold">{title}</div>
      <div className="text-sm text-gray-400 mt-1">{desc}</div>
    </div>
  );
}

function TestimonialCard({ name, role, quote }) {
  return (
    <div className="p-4 rounded-xl bg-gradient-to-b from-gray-900 to-black border border-gray-800">
      <div className="flex items-center gap-3 mb-3">
        <div className="w-12 h-12 rounded-full bg-green-800 flex items-center justify-center font-bold">{name[0]}</div>
        <div>
          <div className="font-semibold">{name}</div>
          <div className="text-sm text-gray-400">{role}</div>
        </div>
      </div>
      <div className="text-gray-300">“{quote}”</div>
    </div>
  );
}
