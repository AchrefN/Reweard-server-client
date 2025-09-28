const path = require('path');
const mongoose = require('mongoose');
const { GridFsStorage } = require('multer-gridfs-storage');
const dbName = process.env.db;
const username = process.env.ATLAS_USERNAME;
const pw = process.env.ATLAS_PASSWORD;
const multer = require('multer');
const Grid = require('gridfs-stream');
const crypto = require('crypto');
require("dotenv").config();
const { GridFSBucket } = require('mongodb');

  // const storage = multer.diskStorage({
  //   destination: function(req, file, cb) {
  //     return cb(null, './images')
  //   },
  
  //   filename: function (req, file, cb) {
  //     cb(null, file.originalname + '-' + Date.now() + path.extname(file.originalname));
  //   },
  // });
 
 
const mongoURI = `mongodb+srv://${username}:${pw}@cluster0.ajw0g.mongodb.net/${dbName}?retryWrites=true&w=majority&appName=Cluster0`;
  const conn = mongoose.createConnection(mongoURI, {
    useNewUrlParser: true,
    useUnifiedTopology: true,
  });
  
  // Init GridFS
  let gfs;
  conn.once('open', () => {
    // gfs = Grid(conn.db, mongoose.mongo);
    // gfs.collection('uploads'); 
    bucket = new GridFSBucket(conn.db, { bucketName: 'uploads' }); // Change bucket name if needed

  });



  const storage = new GridFsStorage({
    url: mongoURI,
    // file: (req, file) => {
    //   return new Promise((resolve, reject) => {
    //     crypto.randomBytes(16, (err, buf) => {
    //       if (err) return reject(err);
    //       const filename = buf.toString('hex') + path.extname(file.originalname);
    //       const fileInfo = {
    //         filename,
    //         bucketName: 'uploads', 
    //       };
    //       resolve(fileInfo);
    //     });
    //   });
    // },
    file: (req, file) => {
      return {
        filename: `${Date.now()}-${file.originalname}`,
        bucketName: 'uploads', // Should match GridFSBucket name
      };}
})
  
  

  const fileFilter = (req, file, cb) => {
    const mimeTypes = ['image/jpeg', 'image/png', 'image/gif', 'image/jpg'];
    
    // Check if the file's mimetype is one of the allowed types
    if (mimeTypes.includes(file.mimetype)) {
      cb(null, true); // Accept the file
    } else {
      //cb(new Error('Only image files are allowed'), false); // Reject the file
      cb('Only image files are allowed', false); // Reject the file
    }
  };

  const upload0 = multer({ storage: storage ,fileFilter : fileFilter,  limits: {
    fileSize: 10* 1024 * 1024, // Limit file size to 5MB
  }, });
  // const upload = multer({ storage: multer.memoryStorage() ,fileFilter : fileFilter,limits: {
  const upload = multer({ storage: storage ,fileFilter : fileFilter,limits: {
    fileSize: 10* 1024 * 1024, // Limit file size to 5MB
  },});

  const handleMulterError = (uploadFn) => {
    return (req, res, next) => {
        uploadFn(req, res, (err) => {
          if (err instanceof multer.MulterError) {
            return res.status(400).json({ errors: {itemPics:  err }});
        } else if (err) {
            return res.status(400).json({ errors: {itemPics:  err} });
        }
            next();
        });
    };
};


  const uploadSingle =handleMulterError (upload.array("files",1))
  const uploadMultiple =  handleMulterError (upload.array("files",5))

const findImages =  async  (req, res) => {
  
  try {
    if (!bucket) {
      console.error('GridFSBucket is not initialized');
      return res.status(500).json({ message: 'GridFSBucket is not initialized' });
    }

    const files = await bucket.find({ filename: req.params.filename }).toArray();
    
    if (!files || files.length === 0) {
      return res.status(404).json({ message: 'No file found' });
    }

    res.set('Content-Type', files[0].contentType);
    
    const readStream = bucket.openDownloadStreamByName(req.params.filename);
    readStream.pipe(res);
  } catch (error) {
    console.error('Error retrieving image:', error);
    res.status(500).json({ message: 'Error retrieving image', error: error.message });
  }

  
  }
  
  const uploadMiddleware = (req, res, next) => {
    // Use multer upload instance
    upload.array('files', 5)(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: err.message });
      }
  
      // Retrieve uploaded files
      const files = req.files;
      const errors = [];
  
      // Validate file types and sizes
      files.forEach((file) => {
        const allowedTypes = ['image/jpeg', 'image/png'];
        const maxSize = 5 * 1024 * 1024; // 5MB
  
        if (!allowedTypes.includes(file.mimetype)) {
          errors.push(`Invalid file type: ${file.originalname}`);
        }
  
        if (file.size > maxSize) {
          errors.push(`File too large: ${file.originalname}`);
        }
      });
  
      // Handle validation errors
      if (errors.length > 0) {
        // Remove uploaded files
        files.forEach((file) => {
          fs.unlinkSync(file.path);
        });
  
        return res.status(400).json({ errors });
      }
  
      // Attach files to the request object
      req.files = files;
  
      // Proceed to the next middleware or route handler
      next();
    });
  };
  
  module.exports ={upload , uploadSingle, uploadMultiple, findImages}