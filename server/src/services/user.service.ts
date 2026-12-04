import { catchAsync } from "../utils/catchAsync";
import { User } from "../models/user.modal";

const getUser = catchAsync(
  async (select: any) => {
    return await User.findOne();
  },
);
