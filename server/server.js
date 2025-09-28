const express = require("express");
require("dotenv").config();
const app = express();
const port = process.env.port;
const cors = require("cors");
var multer = require("multer");
const cookieParser = require('cookie-parser')
const http = require("http");
const { Server } = require("socket.io");


app.use('/uploads', express.static('uploads'));

const githubUri = process.env.VITE_GITHUB_URI;
const isGitHubCodespace = !!githubUri;


const range=(req,res, next) => {

  res.header ('Access-Control-Expose-Headers', "*")

  res.header ('Content-Range', "bytes 0-19/20")
  
  next()
}
app.use(range)
app.set("trust proxy", true);

const allowedOrigins = [
  // "http://192.168.1.77:8081",
      process.env.PUBLIC_URL,

  'http://localhost:5173',
  'http://localhost:3000',
  'http://localhost:8001',
  "https://friendly-potato-ww965p6v7g525pq9-5173.app.github.dev/"
]; 

if (isGitHubCodespace) {
  allowedOrigins.push(githubUri);
}
const corsOptions = {
  origin: true,
  //     origin:
  //      function (origin, callback) {
  //   console.log(`🌍 CORS origin check: ${origin}`);
  //   if (!origin || allowedOrigins.includes(origin)) {
  //     callback(null, true);
  //   } else {
  //     callback(new Error('Not allowed by CORS'));
  //   }
  // },
   
  credentials: true,
  methods: ['GET', 'POST', 'PATCH', 'DELETE', 'PUT', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization']
};



app.use(cors(corsOptions));  // <-- FIRST
app.options('*', cors(corsOptions)); 
app.use(express.json());
app.use(express.urlencoded({ extended: true }));


// Debug log
app.use((req, res, next) => {
  console.log(`🔵 ${req.method} ${req.url} from ${req.headers.host}`);
  next();
});


app.options('*', (req, res) => {
  // res.header('Access-Control-Allow-Origin', corsOptions.origin);
  res.header('Access-Control-Allow-Origin', "*");
  // res.header('Access-Control-Allow-Origin', corsOptions);
  res.header('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,PUT,OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.header('Access-Control-Allow-Credentials', 'true');
  res.header(  'Access-Control-Allow-Headers','Origin, Content-Type, X-Amz-Date, Authorization, X-Api-Key, X-Amz-Security-Token, locale',
);
  
  res.sendStatus(204);
});
app.use((req, res, next) => {
  if (req.method === 'OPTIONS') {
    console.log('OPTIONS request received for:', req.path);
  }
  next();
});

app.use(cookieParser())

require("./config/mongoose.config");
require("./routes/user.routes")(app);
require("./routes/item.routes")(app);
require("./routes/paymee.routes")(app);
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: 
    "http://localhost:5173", 
    // "*",
    // [,'http://localhost:3000','http://localhost:8001'],
    methods:['GET', 'POST','PATCH','DELETE',"PUT"],
    credentials: true,  // Allow credentials (cookies)

  }, 
});
io.on("connection", (socket) => {
  // console.log(`User Connected: ${socket.id}`);

  socket.on("join_room", (data) => {
    socket.join(data.room);
    console.log(`User : ${data.username} joined room: ${data.room}`);
  });

  socket.on("send_message", (data) => {
    // socket.to(`${data.room}`)
    io.to(data.room).emit("receive_message", data)
    console.log("message sent ==>", data);
  });

  

  socket.on("disconnect", () => {
    // console.log("User Disconnected", socket.id);
  });
});

const HOST = isGitHubCodespace ? '0.0.0.0' : 'localhost';
app.listen(port,HOST , () => {
  console.log(`Example app listening on port ${port}`);
  console.log(`This is host ${HOST}`);
  console.log(`This is github url ${githubUri}`);
  console.log(`This is allowed cors",${JSON.stringify(allowedOrigins)}`);

});
server.listen(8001, () => {
  console.log("SERVER RUNNING");
});

//hello from onedrive online 
// hello from local
