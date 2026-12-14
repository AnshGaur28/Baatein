const User = require('../models/user.model.js')
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken')
const authController = async (req ,res)=>{
    // console.log("Controller is hit")

    try {
        const {username , password , role} = req.body;
        if (typeof username !== "string" || typeof password !== "string" || typeof role !== "string") {
            return res.status(400).send({ message: "Username, password and role are required" });
        }
        const user = await User.findOne({
            username: username,
            role: role,
        });
          // user.password must be a bcrypt hash (see scripts/setAdminPassword.js).
          // Accounts without a password can never log in here.
          const isPasswordValid = user?.password
            ? await bcrypt.compare(password, user.password)
            : false;
          if (!isPasswordValid) {
            return res.status(401).send({ message: "Invalid username or password" });
          }
        
          const token = jwt.sign(
            {
              username : user.username ,
              role: user.role,
            },
            process.env.JWT_SECRET
          );
        //   console.log(token);
          return res.status(200).send({ message: "Logged in successfully 😊 👌" , jwt : token });
        } catch (error) {
          console.log("Login Controller Failed" , error.message);
          res.status(500).send({ error: 'Internal Server Error' });
        }
}

const saveClient = async(req , res)=>{
  const {username , email , mobile} = req.body ;
  // Never take the role from the request: this route needs no password, so
  // accepting "admin" here would let anyone get an admin token.
  const role = "client" ;
  try {
    const existUser = await User.findOne({username : username , role : role , email : email , mobile : mobile })
    if(existUser){
      const token =  jwt.sign(
        {
          username : username ,
          email : email,
          mobile : mobile ,
          role: role,
        },
        process.env.JWT_SECRET
      );
      return res.status(200).send({message : "Successfully saved Client" , jwt : token });
    }
    const newUser = new User({
      username : username ,
      role : role ,
      email : email ,
      mobile : mobile ,
    });
    await newUser.save() ;
    const token = await jwt.sign(
      {
        username : username ,
        email : email,
        mobile : mobile ,
        role: role,
      },
      process.env.JWT_SECRET
    );
    return res.status(200).send({message : "Successfully saved Client" , jwt : token });
  } catch (error) {
    res.status(500).send({ error: 'Internal Server Error' })
  }
}

module.exports = {authController , saveClient} ;