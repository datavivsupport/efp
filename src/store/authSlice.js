import { createSlice } from "@reduxjs/toolkit";

const authSlice = createSlice({
  name: "auth",
  initialState: {
    user: null,
    isAuthenticated: false,
  },
  reducers: {
    setUser: (state, action) => {
      const user = action.payload;
      // A profile save sends the user without efp_access (set once at login, utils/efpAccess.js)
      const keepAccess = user && user.efp_access === undefined && state.user?.id === user.id;
      state.user = keepAccess ? { ...user, efp_access: state.user.efp_access } : user;
      state.isAuthenticated = true;
    },
    logout: (state) => {
      state.user = null;
      state.isAuthenticated = false;
    },
  },
});

export const { setUser, logout } = authSlice.actions;
export default authSlice.reducer;